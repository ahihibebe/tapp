package io.github.ahihibebe.tapp;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public class MainActivity extends Activity {
    private static final String APP_URL = "https://ahihibebe.github.io/tapp/";
    private static final String APK_MIME = "application/vnd.android.package-archive";

    private WebView webView;
    private final Set<Long> pendingApkDownloadIds = new HashSet<>();
    private Uri pendingInstallUri = null;
    private boolean receiverRegistered = false;

    private final BroadcastReceiver downloadCompleteReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) {
                return;
            }
            long downloadId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
            if (downloadId == -1L || !pendingApkDownloadIds.remove(downloadId)) {
                return;
            }
            onApkDownloadFinished(downloadId);
        }
    };

    @SuppressLint({"SetJavaScriptEnabled", "UnspecifiedRegisterReceiverFlag"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(downloadCompleteReceiver, filter, Context.RECEIVER_EXPORTED);
        } else {
            registerReceiver(downloadCompleteReceiver, filter);
        }
        receiverRegistered = true;

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new TAppBridge(), "TAppAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String url = uri.toString();

                if (isApkUrl(uri, url)) {
                    startApkDownload(url, null, APK_MIME);
                    return true;
                }

                if (url.startsWith("https://ahihibebe.github.io/tapp")
                        || url.startsWith("http://ahihibebe.github.io/tapp")) {
                    return false;
                }

                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    Toast.makeText(MainActivity.this, "Không thể mở liên kết", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    String html = "<!doctype html><html><body style='font-family:sans-serif;text-align:center;padding:48px 24px;background:#f1f5f9;color:#0f172a'>"
                            + "<h2 style='color:#0d47a1;margin-bottom:8px'>Không có kết nối mạng</h2>"
                            + "<p style='color:#475569;font-size:14px;margin-bottom:24px'>Vui lòng kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.</p>"
                            + "<a href='" + APP_URL + "' style='display:inline-block;padding:12px 24px;background:#0d47a1;color:#fff;text-decoration:none;border-radius:12px;font-weight:bold'>Thử tải lại</a>"
                            + "</body></html>";
                    view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                if (url.startsWith("blob:") || url.startsWith("data:")) {
                    handleBlobDownload(url, contentDisposition);
                    return;
                }
                startApkDownload(url, contentDisposition, mimeType);
            }
        });

        webView.loadUrl(APP_URL);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pendingInstallUri != null) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls()) {
                Uri uriToInstall = pendingInstallUri;
                pendingInstallUri = null;
                launchApkInstaller(uriToInstall);
            }
        }
    }

    @Override
    protected void onDestroy() {
        if (receiverRegistered) {
            try {
                unregisterReceiver(downloadCompleteReceiver);
            } catch (Exception ignored) {
            }
            receiverRegistered = false;
        }
        super.onDestroy();
    }

    private boolean isApkUrl(Uri uri, String url) {
        if (url == null) return false;
        String lower = url.toLowerCase(Locale.ROOT);
        String path = uri != null && uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";
        return path.endsWith(".apk")
                || lower.contains(".apk?")
                || lower.contains("/releases/download/");
    }

    private boolean isApkDownload(String url, String contentDisposition, String mimeType) {
        Uri parsed = Uri.parse(url != null ? url : "");
        if (isApkUrl(parsed, url)) return true;
        if (contentDisposition != null && contentDisposition.toLowerCase(Locale.ROOT).contains(".apk")) {
            return true;
        }
        return APK_MIME.equalsIgnoreCase(mimeType);
    }

    private String resolveApkFilename(String url, String contentDisposition, String mimeType, boolean isApk) {
        String hintMime = isApk ? APK_MIME : mimeType;
        String guessed = URLUtil.guessFileName(url, contentDisposition, hintMime);
        if (guessed == null || guessed.trim().isEmpty()) {
            guessed = "TApp-download.apk";
        }
        guessed = guessed.replace("\"", "").replaceAll("[^a-zA-Z0-9._-]", "_");
        if (isApk) {
            if (guessed.toLowerCase(Locale.ROOT).endsWith(".bin") || guessed.toLowerCase(Locale.ROOT).endsWith(".dat")) {
                guessed = guessed.substring(0, guessed.length() - 4) + ".apk";
            } else if (!guessed.toLowerCase(Locale.ROOT).endsWith(".apk")) {
                guessed = guessed + ".apk";
            }
        }
        return guessed;
    }

    private void startApkDownload(String url, String contentDisposition, String mimeType) {
        boolean isApk = isApkDownload(url, contentDisposition, mimeType);
        String filename = resolveApkFilename(url, contentDisposition, mimeType, isApk);
        String effectiveMime = isApk
                ? APK_MIME
                : (mimeType != null && !mimeType.isEmpty() ? mimeType : APK_MIME);

        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null && !cookie.isEmpty()) {
                request.addRequestHeader("Cookie", cookie);
            }
            request.setTitle(filename);
            request.setDescription(isApk ? "Đang tải gói cài đặt APK..." : "Đang tải tệp...");
            request.setMimeType(effectiveMime);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.allowScanningByMediaScanner();

            try {
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
            } catch (Exception ignored) {
                request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, filename);
            }

            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                long downloadId = dm.enqueue(request);
                if (isApk) {
                    pendingApkDownloadIds.add(downloadId);
                    Toast.makeText(this, "Đang tải " + filename + " (sẽ tự mở cài đặt khi xong)", Toast.LENGTH_SHORT).show();
                } else {
                    Toast.makeText(this, "Đang tải xuống " + filename, Toast.LENGTH_SHORT).show();
                }
                return;
            }
        } catch (Exception ignored) {
            // Fallback to system browser
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) {
            Toast.makeText(this, "Không thể tải tệp APK", Toast.LENGTH_SHORT).show();
        }
    }

    private void onApkDownloadFinished(long downloadId) {
        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
        if (dm == null) return;

        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        try (Cursor cursor = dm.query(query)) {
            if (cursor == null || !cursor.moveToFirst()) return;

            int statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
            int status = statusIdx >= 0 ? cursor.getInt(statusIdx) : -1;
            if (status != DownloadManager.STATUS_SUCCESSFUL) {
                Toast.makeText(this, "Tải tệp APK không thành công, vui lòng thử lại", Toast.LENGTH_SHORT).show();
                return;
            }

            Uri installUri = dm.getUriForDownloadedFile(downloadId);
            if (installUri == null) {
                int localUriIdx = cursor.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI);
                if (localUriIdx >= 0) {
                    String localUriStr = cursor.getString(localUriIdx);
                    if (localUriStr != null) {
                        installUri = Uri.parse(localUriStr);
                    }
                }
            }
            handleApkReadyForInstall(installUri);
        } catch (Exception ignored) {
            Toast.makeText(this, "Đã tải xong APK. Mở ứng dụng Tải xuống để cài đặt.", Toast.LENGTH_LONG).show();
        }
    }

    private void handleApkReadyForInstall(Uri apkUri) {
        if (apkUri == null) {
            Toast.makeText(this, "Đã tải xong APK. Hãy mở trong thư mục Downloads.", Toast.LENGTH_LONG).show();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            pendingInstallUri = apkUri;
            Toast.makeText(this, "Vui lòng bật 'Cho phép từ nguồn này' để cài đặt APK", Toast.LENGTH_LONG).show();
            try {
                Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                );
                startActivity(permIntent);
                return;
            } catch (Exception ignored) {
                // Continue and attempt system install prompt directly
            }
        }

        launchApkInstaller(apkUri);
    }

    private void launchApkInstaller(Uri apkUri) {
        Uri contentUri = apkUri;
        if ("file".equalsIgnoreCase(apkUri.getScheme()) && apkUri.getPath() != null) {
            Uri provided = ApkFileProvider.getUriForFile(this, new File(apkUri.getPath()));
            if (provided != null) {
                contentUri = provided;
            }
        }

        try {
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, APK_MIME);
            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(installIntent);
            return;
        } catch (Exception ignored) {
            // Try ACTION_INSTALL_PACKAGE fallback
        }

        try {
            Intent fallbackIntent = new Intent(Intent.ACTION_INSTALL_PACKAGE);
            fallbackIntent.setData(contentUri);
            fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(fallbackIntent);
        } catch (Exception ignored) {
            Toast.makeText(this, "Không thể mở trình cài đặt. Hãy mở tệp APK trong Downloads.", Toast.LENGTH_LONG).show();
        }
    }

    private void handleBlobDownload(String url, String contentDisposition) {
        String filename = resolveApkFilename("app.apk", contentDisposition, APK_MIME, true);
        if (url.startsWith("data:")) {
            saveAndInstallDataUrl(url, filename);
            return;
        }
        String safeUrl = url.replace("'", "\\'");
        String safeName = filename.replace("'", "\\'");
        String js = "(function(){"
                + "fetch('" + safeUrl + "').then(function(r){return r.blob();}).then(function(b){"
                + "var fr=new FileReader();"
                + "fr.onloadend=function(){if(window.TAppAndroid){window.TAppAndroid.saveApkDataUrl(fr.result,'" + safeName + "');}};"
                + "fr.readAsDataURL(b);"
                + "}).catch(function(){});"
                + "})();";
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void saveAndInstallDataUrl(String dataUrl, String filename) {
        try {
            int commaIdx = dataUrl.indexOf(',');
            if (commaIdx < 0) return;
            String base64 = dataUrl.substring(commaIdx + 1);
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);

            File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) dir = getCacheDir();
            if (!dir.exists()) dir.mkdirs();

            String safeName = filename.replaceAll("[^a-zA-Z0-9._-]", "_");
            if (!safeName.toLowerCase(Locale.ROOT).endsWith(".apk")) {
                safeName = safeName + ".apk";
            }

            File outFile = new File(dir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
            }

            Uri uri = ApkFileProvider.getUriForFile(this, outFile);
            runOnUiThread(() -> handleApkReadyForInstall(uri));
        } catch (Exception ignored) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "Không thể lưu tệp APK", Toast.LENGTH_SHORT).show());
        }
    }

    private final class TAppBridge {
        @JavascriptInterface
        public void saveApkDataUrl(String dataUrl, String filename) {
            saveAndInstallDataUrl(dataUrl, filename);
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
