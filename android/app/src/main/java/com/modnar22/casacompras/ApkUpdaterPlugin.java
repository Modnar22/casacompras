package com.modnar22.casacompras;

import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    @PluginMethod
    public void download(PluginCall call) {
        final String urlString = call.getString("url");
        final String fileName = call.getString("fileName", "casacompras-update.apk");
        if (urlString == null) {
            call.reject("URL do APK não informada");
            return;
        }

        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                File file = new File(getContext().getCacheDir(), fileName);
                if (file.exists()) file.delete();

                connection = (HttpURLConnection) new URL(urlString).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(20000);
                connection.setRequestProperty("User-Agent", "CasaCompras-Updater");

                int status = connection.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) {
                    throw new java.io.IOException("HTTP " + status);
                }

                final int total = connection.getContentLength();
                byte[] buffer = new byte[16384];
                long downloaded = 0;

                try (InputStream in = connection.getInputStream();
                     OutputStream out = new FileOutputStream(file)) {
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        JSObject progress = new JSObject();
                        progress.put("downloaded", downloaded);
                        progress.put("total", total);
                        progress.put("percent", total > 0 ? (int) (downloaded * 100 / total) : -1);
                        notifyListeners("downloadProgress", progress);
                    }
                }

                JSObject result = new JSObject();
                result.put("path", file.getAbsolutePath());
                result.put("size", file.length());
                call.resolve(result);

                JSObject complete = new JSObject();
                complete.put("path", file.getAbsolutePath());
                notifyListeners("downloadComplete", complete);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Falha no download" : e.getMessage());
            } finally {
                if (connection != null) connection.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        if (path == null) {
            call.reject("Caminho do APK não informado");
            return;
        }
        try {
            File file = new File(path);
            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    file
            );
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Falha ao instalar" : e.getMessage());
        }
    }
}
