package io.github.ahihibebe.tapp;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String APP_URL = "https://ahihibebe.github.io/tapp/";
    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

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

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String url = uri.toString();
                String lower = url.toLowerCase();

                if (lower.endsWith(".apk") || lower.contains("/releases/download/")) {
                    startApkDownload(url, null, "application/vnd.android.package-archive");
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
                    Toast.makeText(MainActivity.this, "Hãy dùng liên kết trực tiếp để tải APK", Toast.LENGTH_SHORT).show();
                    return;
                }
                startApkDownload(url, contentDisposition, mimeType);
            }
        });

        webView.loadUrl(APP_URL);
    }

    private void startApkDownload(String url, String contentDisposition, String mimeType) {
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
            if (!filename.toLowerCase().endsWith(".apk") && url.toLowerCase().contains(".apk")) {
                filename = filename + ".apk";
            }
            request.setMimeType(mimeType != null && !mimeType.isEmpty() ? mimeType : "application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(request);
                Toast.makeText(this, "Đang tải xuống " + filename, Toast.LENGTH_SHORT).show();
                return;
            }
        } catch (Exception ignored) {
            // Fallback to opening in system browser
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) {
            Toast.makeText(this, "Không thể tải tệp APK", Toast.LENGTH_SHORT).show();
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
