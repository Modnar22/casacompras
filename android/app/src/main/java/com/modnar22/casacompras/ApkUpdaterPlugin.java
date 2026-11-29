package com.modnar22.casacompras;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Download de atualização pelo DownloadManager do Android (sem permissão de instalação). */
@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    @PluginMethod
    public void download(PluginCall call) {
        String urlString = call.getString("url");
        String fileName = call.getString("fileName", "CasaCompras-atualizacao.apk");
        if (urlString == null) {
            call.reject("URL do APK não informada");
            return;
        }
        try {
            DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(urlString));
            request.setTitle("CasaCompras - atualização");
            request.setDescription("Baixando nova versão do CasaCompras");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            long id = manager.enqueue(request);

            getContext().getSharedPreferences("apk_update", Context.MODE_PRIVATE)
                    .edit().putLong("lastDownloadId", id).apply();

            JSObject result = new JSObject();
            result.put("id", id);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Falha ao iniciar download" : e.getMessage());
        }
    }

    @PluginMethod
    public void progress(PluginCall call) {
        Long id = call.getLong("id");
        if (id == null) {
            id = getContext().getSharedPreferences("apk_update", Context.MODE_PRIVATE)
                    .getLong("lastDownloadId", -1);
        }
        if (id == null || id < 0) {
            call.reject("Download não encontrado");
            return;
        }
        try {
            DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Query query = new DownloadManager.Query().setFilterById(id);
            JSObject result = new JSObject();
            try (Cursor cursor = manager.query(query)) {
                if (cursor == null || !cursor.moveToFirst()) {
                    result.put("status", "missing");
                    result.put("downloaded", 0);
                    result.put("total", 0);
                    result.put("percent", 0);
                } else {
                    int status = cursor.getInt(cursor.getColumnIndex(DownloadManager.COLUMN_STATUS));
                    long downloaded = cursor.getLong(cursor.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    long total = cursor.getLong(cursor.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                    String state = "downloading";
                    if (status == DownloadManager.STATUS_SUCCESSFUL) state = "success";
                    else if (status == DownloadManager.STATUS_FAILED) state = "failed";
                    else if (status == DownloadManager.STATUS_PAUSED) state = "paused";
                    else if (status == DownloadManager.STATUS_PENDING) state = "pending";
                    result.put("status", state);
                    result.put("downloaded", downloaded);
                    result.put("total", total);
                    result.put("percent", total > 0 ? (int) (downloaded * 100 / total) : 0);
                }
            }
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Falha ao consultar download" : e.getMessage());
        }
    }

    @PluginMethod
    public void openDownloads(PluginCall call) {
        try {
            Intent intent = new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Não foi possível abrir os downloads" : e.getMessage());
        }
    }
}
