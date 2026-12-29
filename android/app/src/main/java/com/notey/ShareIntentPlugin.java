package com.notey;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.util.Log;
import android.webkit.MimeTypeMap;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "ShareIntent")
public class ShareIntentPlugin extends Plugin {
    private static final String TAG = "NoteyShareIntent";
    private static final String PREFS_NAME = "notey_pending_shares";
    private static final String KEY_QUEUE = "queue";
    private static final String CACHE_DIR_NAME = "pending_shares";
    private static final int COPY_BUFFER_SIZE = 32 * 1024;
    private static final long MAX_STAGED_FILE_BYTES = 512L * 1024L * 1024L; // 512 MB safety cap

    private static final Object QUEUE_LOCK = new Object();
    private static WeakReference<ShareIntentPlugin> activeInstance = new WeakReference<>(null);

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance.get() == this) {
            activeInstance.clear();
        }
        super.handleOnDestroy();
    }

    public static boolean isShareIntent(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        return Intent.ACTION_SEND.equals(action) || Intent.ACTION_SEND_MULTIPLE.equals(action);
    }

    public static boolean captureIntent(Context context, Intent intent) {
        if (context == null || !isShareIntent(intent)) return false;

        try {
            String action = intent.getAction();
            String subject = cleanString(intent.getStringExtra(Intent.EXTRA_SUBJECT));
            CharSequence extraTextSeq = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            String text = cleanString(extraTextSeq != null ? extraTextSeq.toString() : null);

            Set<Uri> uris = new LinkedHashSet<>();
            if (Intent.ACTION_SEND.equals(action)) {
                Uri single = getParcelableUri(intent, Intent.EXTRA_STREAM);
                if (single != null) uris.add(single);
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                ArrayList<Uri> list = getParcelableUriList(intent, Intent.EXTRA_STREAM);
                if (list != null) {
                    for (Uri uri : list) {
                        if (uri != null) uris.add(uri);
                    }
                }
            }

            ClipData clipData = intent.getClipData();
            if (clipData != null) {
                for (int i = 0; i < clipData.getItemCount(); i++) {
                    ClipData.Item item = clipData.getItemAt(i);
                    if (item == null) continue;
                    Uri clipUri = item.getUri();
                    if (clipUri != null) {
                        uris.add(clipUri);
                    } else if (text == null && item.getText() != null) {
                        text = cleanString(item.getText().toString());
                    }
                }
            }

            List<JSONObject> stagedFiles = new ArrayList<>();
            int skippedFiles = 0;
            File cacheRoot = getPendingShareDir(context);
            if (!cacheRoot.exists()) {
                //noinspection ResultOfMethodCallIgnored
                cacheRoot.mkdirs();
            }

            ContentResolver resolver = context.getContentResolver();
            String intentType = cleanString(intent.getType());

            for (Uri uri : uris) {
                JSONObject fileObj = stageUri(context, resolver, cacheRoot, uri, intentType);
                if (fileObj != null) {
                    stagedFiles.add(fileObj);
                } else {
                    skippedFiles++;
                }
            }

            if (subject == null && text == null && stagedFiles.isEmpty() && skippedFiles == 0) {
                return false;
            }

            JSONObject entry = new JSONObject();
            entry.put("id", "sh_" + UUID.randomUUID().toString().replace("-", ""));
            if (subject != null) entry.put("title", subject);
            if (text != null) entry.put("text", text);
            entry.put("createdAt", System.currentTimeMillis());
            entry.put("skippedFiles", skippedFiles);

            JSONArray filesArr = new JSONArray();
            for (JSONObject f : stagedFiles) {
                filesArr.put(f);
            }
            entry.put("files", filesArr);

            synchronized (QUEUE_LOCK) {
                JSONArray queue = readQueue(context);
                queue.put(entry);
                writeQueue(context, queue);
            }

            notifyShareReceived();
            return true;
        } catch (Exception ex) {
            Log.e(TAG, "Failed to capture incoming share intent", ex);
            return false;
        }
    }

    private static void notifyShareReceived() {
        ShareIntentPlugin plugin = activeInstance.get();
        if (plugin != null) {
            JSObject payload = new JSObject();
            payload.put("timestamp", System.currentTimeMillis());
            plugin.notifyListeners("shareReceived", payload);
        }
    }

    @PluginMethod
    public void getPendingShares(PluginCall call) {
        try {
            JSArray shares = new JSArray();
            synchronized (QUEUE_LOCK) {
                JSONArray queue = readQueue(getContext());
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject obj = queue.optJSONObject(i);
                    if (obj != null) {
                        shares.put(new JSObject(obj.toString()));
                    }
                }
            }
            JSObject result = new JSObject();
            result.put("shares", shares);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Could not read pending shares", ex);
        }
    }

    @PluginMethod
    public void acknowledgeShare(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Missing share id");
            return;
        }
        try {
            File cacheRoot = getPendingShareDir(getContext());
            synchronized (QUEUE_LOCK) {
                JSONArray queue = readQueue(getContext());
                JSONArray next = new JSONArray();
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject obj = queue.optJSONObject(i);
                    if (obj == null) continue;
                    if (id.equals(obj.optString("id"))) {
                        deleteStagedFilesForEntry(cacheRoot, obj);
                    } else {
                        next.put(obj);
                    }
                }
                writeQueue(getContext(), next);
            }
            call.resolve();
        } catch (Exception ex) {
            call.reject("Could not acknowledge share", ex);
        }
    }

    private static File getPendingShareDir(Context context) {
        return new File(context.getCacheDir(), CACHE_DIR_NAME);
    }

    private static JSONArray readQueue(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_QUEUE, "[]");
        try {
            return new JSONArray(raw != null ? raw : "[]");
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    private static void writeQueue(Context context, JSONArray queue) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_QUEUE, queue.toString()).commit();
    }

    private static void deleteStagedFilesForEntry(File cacheRoot, JSONObject entry) {
        try {
            String canonicalRoot = cacheRoot.getCanonicalPath() + File.separator;
            JSONArray files = entry.optJSONArray("files");
            if (files == null) return;
            for (int i = 0; i < files.length(); i++) {
                JSONObject f = files.optJSONObject(i);
                if (f == null) continue;
                String path = f.optString("path", "");
                if (path.isEmpty()) continue;
                File target = new File(path);
                String canonicalTarget = target.getCanonicalPath();
                if (canonicalTarget.startsWith(canonicalRoot) && target.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    target.delete();
                }
            }
        } catch (Exception ex) {
            Log.w(TAG, "Could not clean up staged share files", ex);
        }
    }

    private static JSONObject stageUri(
            Context context,
            ContentResolver resolver,
            File cacheRoot,
            Uri uri,
            String fallbackMime
    ) {
        String scheme = uri.getScheme();
        if (scheme == null || (!"content".equalsIgnoreCase(scheme) && !"file".equalsIgnoreCase(scheme))) {
            return null;
        }

        if ("file".equalsIgnoreCase(scheme)) {
            try {
                String rawPath = uri.getPath();
                if (rawPath == null || rawPath.isEmpty()) return null;
                String canonicalTarget = new File(rawPath).getCanonicalPath();
                String privateRoot = context.getApplicationInfo().dataDir;
                if (privateRoot != null && canonicalTarget.startsWith(privateRoot)) {
                    Log.w(TAG, "Blocked sharing private app file");
                    return null;
                }
            } catch (Exception ex) {
                return null;
            }
        }

        String mimeType = resolver.getType(uri);
        if (mimeType == null || mimeType.trim().isEmpty() || "*/*".equals(mimeType)) {
            mimeType = fallbackMime != null && !"*/*".equals(fallbackMime)
                    ? fallbackMime
                    : "application/octet-stream";
        }

        String displayName = resolveDisplayName(resolver, uri, mimeType);
        String ext = extractExtension(displayName);
        if (ext.isEmpty()) {
            String mapped = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType);
            if (mapped != null && !mapped.isEmpty()) {
                ext = "." + mapped.toLowerCase();
                displayName = displayName + ext;
            }
        }

        String safeStorageName = "share_" + UUID.randomUUID().toString().replace("-", "") + ext;
        File outFile = new File(cacheRoot, safeStorageName);

        long totalBytes = 0;
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) return null;
            try (FileOutputStream out = new FileOutputStream(outFile)) {
                byte[] buffer = new byte[COPY_BUFFER_SIZE];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    totalBytes += read;
                    if (totalBytes > MAX_STAGED_FILE_BYTES) {
                        throw new IllegalStateException("Shared file exceeds size limit");
                    }
                    out.write(buffer, 0, read);
                }
            }

            if (totalBytes <= 0) {
                //noinspection ResultOfMethodCallIgnored
                outFile.delete();
                return null;
            }

            JSONObject obj = new JSONObject();
            obj.put("name", displayName);
            obj.put("mimeType", mimeType);
            obj.put("sizeBytes", totalBytes);
            obj.put("path", outFile.getAbsolutePath());
            return obj;
        } catch (Exception ex) {
            Log.w(TAG, "Failed to stage shared URI: " + uri, ex);
            if (outFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                outFile.delete();
            }
            return null;
        }
    }

    private static String resolveDisplayName(ContentResolver resolver, Uri uri, String mimeType) {
        String name = null;
        if ("content".equalsIgnoreCase(uri.getScheme())) {
            try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) {
                        name = cursor.getString(idx);
                    }
                }
            } catch (Exception ignored) {
                // Fall back to URI segment or generated name
            }
        }
        if (name == null || name.trim().isEmpty()) {
            name = uri.getLastPathSegment();
        }
        if (name == null || name.trim().isEmpty()) {
            if (mimeType.startsWith("image/")) name = "shared-image";
            else if (mimeType.startsWith("video/")) name = "shared-video";
            else if (mimeType.startsWith("audio/")) name = "shared-audio";
            else if ("application/pdf".equals(mimeType)) name = "shared-document.pdf";
            else name = "shared-file";
        }

        // Strip directory traversal characters and limit length
        name = name.replace('\\', '_').replace('/', '_').replaceAll("[\\p{Cntrl}]", "").trim();
        if (name.startsWith(".")) name = "shared" + name;
        if (name.isEmpty()) name = "shared-file";
        if (name.length() > 160) name = name.substring(name.length() - 160);
        return name;
    }

    private static String extractExtension(String name) {
        int dot = name.lastIndexOf('.');
        if (dot <= 0 || dot >= name.length() - 1) return "";
        String ext = name.substring(dot).toLowerCase();
        if (ext.length() > 12 || !ext.matches("\\.[a-z0-9]+")) return "";
        return ext;
    }

    private static String cleanString(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    @SuppressWarnings("deprecation")
    private static Uri getParcelableUri(Intent intent, String key) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(key, Uri.class);
        }
        return intent.getParcelableExtra(key);
    }

    @SuppressWarnings("deprecation")
    private static ArrayList<Uri> getParcelableUriList(Intent intent, String key) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableArrayListExtra(key, Uri.class);
        }
        return intent.getParcelableArrayListExtra(key);
    }
}
