package io.github.ahihibebe.tapp;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;

public class ApkFileProvider extends ContentProvider {
    private static final String[] COLUMNS = {
            OpenableColumns.DISPLAY_NAME,
            OpenableColumns.SIZE
    };

    public static String getAuthority(Context context) {
        return context.getPackageName() + ".apkprovider";
    }

    public static Uri getUriForFile(Context context, File file) {
        if (context == null || file == null) return null;
        try {
            String canonicalFile = file.getCanonicalPath();
            File appDownloads = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (appDownloads != null) {
                String base = appDownloads.getCanonicalPath() + File.separator;
                if (canonicalFile.startsWith(base)) {
                    return new Uri.Builder()
                            .scheme("content")
                            .authority(getAuthority(context))
                            .appendPath("app_downloads")
                            .appendPath(file.getName())
                            .build();
                }
            }

            File publicDownloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            if (publicDownloads != null) {
                String base = publicDownloads.getCanonicalPath() + File.separator;
                if (canonicalFile.startsWith(base)) {
                    return new Uri.Builder()
                            .scheme("content")
                            .authority(getAuthority(context))
                            .appendPath("public_downloads")
                            .appendPath(file.getName())
                            .build();
                }
            }

            File cacheDir = context.getCacheDir();
            if (cacheDir != null) {
                String base = cacheDir.getCanonicalPath() + File.separator;
                if (canonicalFile.startsWith(base)) {
                    return new Uri.Builder()
                            .scheme("content")
                            .authority(getAuthority(context))
                            .appendPath("cache")
                            .appendPath(file.getName())
                            .build();
                }
            }
        } catch (IOException ignored) {
            return null;
        }
        return null;
    }

    private File resolveFile(Uri uri) {
        Context context = getContext();
        if (context == null || uri == null) return null;
        List<String> segments = uri.getPathSegments();
        if (segments == null || segments.size() != 2) return null;

        String root = segments.get(0);
        String name = segments.get(1);
        if (name == null || name.isEmpty() || name.contains("..") || name.contains("/") || name.contains("\\")) {
            return null;
        }

        File baseDir = null;
        if ("app_downloads".equals(root)) {
            baseDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        } else if ("public_downloads".equals(root)) {
            baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        } else if ("cache".equals(root)) {
            baseDir = context.getCacheDir();
        }
        if (baseDir == null) return null;

        try {
            File target = new File(baseDir, name);
            String baseCanonical = baseDir.getCanonicalPath() + File.separator;
            if (!target.getCanonicalPath().startsWith(baseCanonical)) {
                return null;
            }
            return target;
        } catch (IOException ignored) {
            return null;
        }
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File file = resolveFile(uri);
        if (file == null || !file.exists()) {
            return new MatrixCursor(COLUMNS, 0);
        }

        String[] cols = projection != null ? projection : COLUMNS;
        Object[] values = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) {
                values[i] = file.getName();
            } else if (OpenableColumns.SIZE.equals(cols[i])) {
                values[i] = file.length();
            }
        }
        MatrixCursor cursor = new MatrixCursor(cols, 1);
        cursor.addRow(values);
        return cursor;
    }

    @Override
    public String getType(Uri uri) {
        File file = resolveFile(uri);
        if (file != null && file.getName().toLowerCase().endsWith(".apk")) {
            return "application/vnd.android.package-archive";
        }
        return "application/octet-stream";
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = resolveFile(uri);
        if (file == null || !file.exists()) {
            throw new FileNotFoundException("APK file not found");
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException("Read-only provider");
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read-only provider");
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read-only provider");
    }
}
