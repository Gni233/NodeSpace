package com.nodespace.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "SafPlugin")
public class SafPlugin extends Plugin {

    private Uri currentTreeUri;
    private String currentFolderName = "";
    private static final String PREFS_NAME = "saf_prefs";
    private static final String KEY_URI = "tree_uri";
    private static final String KEY_NAME = "folder_name";
    private static final Pattern BACKUP_CACHE_NAME = Pattern.compile("nodespace-backup-[a-zA-Z0-9-]+\\.json");
    private static final Pattern GRAPH_PRINT_CACHE_NAME = Pattern.compile("nodespace-print-[a-zA-Z0-9-]+\\.(png|html)");
    private static final String[] CHILD_COLUMNS = {
        Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE,
        Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED,
    };

    private static class Entry {
        final Uri uri;
        final String name;
        final boolean directory;
        final long size;
        final long mtime;

        Entry(Uri uri, String name, boolean directory, long size, long mtime) {
            this.uri = uri;
            this.name = name;
            this.directory = directory;
            this.size = size;
            this.mtime = mtime;
        }
    }

    private void loadSavedUri() {
        currentTreeUri = null;
        currentFolderName = "";
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String uriStr = prefs.getString(KEY_URI, null);
        String name = prefs.getString(KEY_NAME, "");
        if (uriStr != null) {
            Uri uri = Uri.parse(uriStr);
            List<UriPermission> perms = getContext().getContentResolver().getPersistedUriPermissions();
            for (UriPermission p : perms) {
                if (p.getUri().equals(uri) && p.isReadPermission()) {
                    currentTreeUri = uri;
                    currentFolderName = name;
                    return;
                }
            }
        }
    }

    private void saveUri(Uri uri, String name) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_URI, uri.toString())
            .putString(KEY_NAME, name)
            .apply();
        currentTreeUri = uri;
        currentFolderName = name;
    }

    private String extractFolderName(Uri treeUri) {
        String docId = DocumentsContract.getTreeDocumentId(treeUri);
        int colon = docId.indexOf(':');
        if (colon >= 0) {
            String path = docId.substring(colon + 1);
            int lastSlash = path.lastIndexOf('/');
            return lastSlash >= 0 ? path.substring(lastSlash + 1) : path;
        }
        return docId;
    }

    private DocumentFile getRootDir() {
        if (currentTreeUri == null) return null;
        return DocumentFile.fromTreeUri(getContext(), currentTreeUri);
    }

    /** Open SAF directory picker */
    @PluginMethod
    public void pickDirectory(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        startActivityForResult(call, intent, "pickDirectoryResult");
    }

    @ActivityCallback
    private void pickDirectoryResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() == android.app.Activity.RESULT_OK && result.getData() != null) {
            Uri treeUri = result.getData().getData();
            if (treeUri == null) {
                call.reject("No directory selected");
                return;
            }
            // Persist permission
            int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
            try {
                getContext().getContentResolver().takePersistableUriPermission(treeUri, flags);
            } catch (Exception e) {
                call.reject("Permission persist failed: " + e.getMessage());
                return;
            }
            DocumentFile directory = DocumentFile.fromTreeUri(getContext(), treeUri);
            String displayName = directory == null ? null : directory.getName();
            String name = displayName == null || displayName.isEmpty() ? extractFolderName(treeUri) : displayName;
            saveUri(treeUri, name);
            JSObject res = new JSObject();
            res.put("path", treeUri.toString());
            res.put("name", name);
            call.resolve(res);
        } else {
            call.reject("Directory picker cancelled");
        }
    }

    /** Save a staged backup to a document chosen by the user. */
    @PluginMethod
    public void saveBackup(PluginCall call) {
        pickStagedDocument(call, BACKUP_CACHE_NAME, "application/json");
    }

    @PluginMethod
    public void saveGraphPrint(PluginCall call) {
        String cacheName = call.getString("cacheName", "");
        pickStagedDocument(call, GRAPH_PRINT_CACHE_NAME, cacheName.endsWith(".png") ? "image/png" : "text/html");
    }

    private void pickStagedDocument(PluginCall call, Pattern cachePattern, String mimeType) {
        String fileName = call.getString("fileName");
        File staged = getStagedDocument(call, cachePattern);
        if (fileName == null || fileName.trim().isEmpty() || staged == null) {
            call.reject("A file name and a valid export cache name are required");
            return;
        }
        if (!staged.isFile()) {
            call.reject("The staged file is missing");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        try {
            startActivityForResult(call, intent, "saveStagedDocumentResult");
        } catch (Exception e) {
            call.reject("Could not open the document picker: " + e.getMessage());
        }
    }

    private File getStagedDocument(PluginCall call, Pattern cachePattern) {
        String cacheName = call.getString("cacheName");
        if (cacheName == null || !cachePattern.matcher(cacheName).matches()) return null;
        return new File(getContext().getCacheDir(), cacheName);
    }

    @ActivityCallback
    private void saveStagedDocumentResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Intent data = result.getData();
        Uri destination = data == null ? null : data.getData();
        File staged = getStagedDocument(call, BACKUP_CACHE_NAME);
        if (staged == null) staged = getStagedDocument(call, GRAPH_PRINT_CACHE_NAME);
        if (result.getResultCode() != Activity.RESULT_OK || destination == null
                || !ContentResolver.SCHEME_CONTENT.equals(destination.getScheme()) || staged == null) {
            call.reject("No export destination was returned");
            return;
        }
        File source = staged;
        execute(() -> {
            try (InputStream input = new FileInputStream(source);
                 OutputStream output = getContext().getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new IOException("Could not open the destination document");
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                }
            } catch (Exception e) {
                call.reject("Export write failed: " + e.getMessage());
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }

    /** Restore previously-picked directory */
    @PluginMethod
    public void restoreDirectory(PluginCall call) {
        loadSavedUri();
        if (currentTreeUri != null) {
            JSObject res = new JSObject();
            res.put("path", currentTreeUri.toString());
            res.put("name", currentFolderName);
            call.resolve(res);
        } else {
            call.reject("No saved directory");
        }
    }

    private static boolean validPathSegment(String value) {
        return value != null && !value.isEmpty() && !value.equals(".") && !value.equals("..")
            && value.indexOf('/') < 0 && value.indexOf('\\') < 0 && value.indexOf(':') < 0
            && value.chars().noneMatch(c -> c < 32 || c == 127);
    }

    private static String[] pathSegments(String relative) throws IOException {
        if (relative.isEmpty()) return new String[0];
        String[] segments = relative.split("/", -1);
        for (String segment : segments) {
            if (!validPathSegment(segment)) throw new IOException("Invalid relative path");
        }
        return segments;
    }

    private List<Entry> children(Uri directory) throws IOException {
        Uri childUri = DocumentsContract.buildChildDocumentsUriUsingTree(directory, DocumentsContract.getDocumentId(directory));
        List<Entry> entries = new ArrayList<>();
        try (Cursor cursor = getContext().getContentResolver().query(childUri, CHILD_COLUMNS, null, null, null)) {
            if (cursor == null) throw new IOException("Unable to list the directory");
            while (cursor.moveToNext()) {
                String name = cursor.getString(1);
                if (!validPathSegment(name)) continue;
                Uri uri = DocumentsContract.buildDocumentUriUsingTree(directory, cursor.getString(0));
                entries.add(new Entry(uri, name, Document.MIME_TYPE_DIR.equals(cursor.getString(2)),
                    cursor.isNull(3) ? -1 : cursor.getLong(3), cursor.getLong(4)));
            }
        }
        return entries;
    }

    private Entry findChild(Uri directory, String name) throws IOException {
        for (Entry child : children(directory)) {
            if (child.name.equals(name)) return child;
        }
        return null;
    }

    private Uri findDirectory(Uri root, String relative, boolean create) throws IOException {
        Uri directory = root;
        for (String segment : pathSegments(relative)) {
            Entry child = findChild(directory, segment);
            if (child != null) {
                if (!child.directory) throw new IOException("Not a directory: " + segment);
                directory = child.uri;
            } else if (create) {
                directory = DocumentsContract.createDocument(getContext().getContentResolver(), directory, Document.MIME_TYPE_DIR, segment);
                if (directory == null) throw new IOException("Unable to create directory: " + segment);
            } else {
                return null;
            }
        }
        return directory;
    }

    private interface DirectoryOperation {
        JSObject run(Uri root) throws IOException;
    }

    // Capacitor serializes plugin calls. Capture the authorized tree before doing filesystem work.
    private void withDirectory(PluginCall call, DirectoryOperation operation) {
        DocumentFile root = getRootDir();
        if (root == null) {
            call.reject("No directory selected");
            return;
        }
        try {
            call.resolve(operation.run(root.getUri()));
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    private static boolean publicDirectory(String name) {
        return !name.startsWith(".") && !name.equals("node_modules");
    }

    private void collectEntries(Uri directory, String prefix, boolean recursive, JSArray entries) throws IOException {
        for (Entry child : children(directory)) {
            String relative = prefix + child.name;
            JSObject entry = new JSObject().put("path", relative).put("name", child.name)
                .put("kind", child.directory ? "directory" : "file").put("size", child.size).put("mtime", child.mtime);
            if (!child.directory) entry.put("uri", child.uri.toString());
            entries.put(entry);
            if (recursive && child.directory && publicDirectory(child.name)) {
                collectEntries(child.uri, relative + "/", true, entries);
            }
        }
    }

    /** List Vault resources relative to the authorized tree. */
    @PluginMethod
    public void listWorkspaceEntries(PluginCall call) {
        withDirectory(call, root -> {
            JSArray entries = new JSArray();
            collectEntries(root, "", Boolean.TRUE.equals(call.getBoolean("recursive")), entries);
            return new JSObject().put("entries", entries);
        });
    }

    private JSArray graphFiles(Uri directory, boolean recursive) throws IOException {
        JSArray files = new JSArray();
        for (Entry child : children(directory)) {
            if (recursive && child.directory && publicDirectory(child.name)) {
                JSArray nested = graphFiles(child.uri, true);
                if (nested.length() > 0) {
                    files.put(new JSObject().put("name", child.name).put("kind", "directory").put("children", nested));
                }
            } else if (!child.directory && child.name.toLowerCase(Locale.ROOT).endsWith(".json")) {
                files.put(new JSObject().put("name", child.name).put("kind", "file").put("children", new JSArray()));
            }
        }
        return files;
    }

    /** List graph JSON files under the selected graph directory. */
    @PluginMethod
    public void listFiles(PluginCall call) {
        withDirectory(call, root -> {
            String relative = call.getString("directory", "");
            Uri directory = findDirectory(root, relative, false);
            return new JSObject().put("files", directory == null ? new JSArray() : graphFiles(directory, !relative.isEmpty()));
        });
    }

    private Entry findFile(Uri root, String relative) throws IOException {
        pathSegments(relative);
        if (relative.isEmpty()) throw new IOException("A file path is required");
        int slash = relative.lastIndexOf('/');
        Uri parent = findDirectory(root, slash < 0 ? "" : relative.substring(0, slash), false);
        if (parent == null) return null;
        Entry file = findChild(parent, relative.substring(slash + 1));
        return file != null && !file.directory ? file : null;
    }

    @PluginMethod
    public void statFile(PluginCall call) {
        withDirectory(call, root -> {
            Entry file = findFile(root, call.getString("fileName", ""));
            if (file == null) return new JSObject();
            return new JSObject().put("size", file.size).put("mtime", file.mtime);
        });
    }

    /** Read UTF-8 text from within the authorized tree. */
    @PluginMethod
    public void readFile(PluginCall call) {
        withDirectory(call, root -> {
            String fileName = call.getString("fileName", "");
            Entry file = findFile(root, fileName);
            if (file == null) throw new IOException("File not found: " + fileName);
            try (InputStream input = getContext().getContentResolver().openInputStream(file.uri)) {
                if (input == null) throw new IOException("Could not open the file for reading");
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
                    StringBuilder content = new StringBuilder();
                    char[] buffer = new char[8192];
                    int count;
                    while ((count = reader.read(buffer)) != -1) content.append(buffer, 0, count);
                    return new JSObject().put("data", content.toString());
                }
            }
        });
    }

    /** Write graph JSON within the authorized tree, creating parent directories as needed. */
    @PluginMethod
    public void writeFile(PluginCall call) {
        withDirectory(call, root -> {
            String fileName = call.getString("fileName", "");
            String data = call.getString("data");
            pathSegments(fileName);
            if (data == null || !fileName.toLowerCase(Locale.ROOT).endsWith(".json")) {
                throw new IOException("A graph file name and data are required");
            }
            int slash = fileName.lastIndexOf('/');
            String leaf = fileName.substring(slash + 1);
            Uri parent = findDirectory(root, slash < 0 ? "" : fileName.substring(0, slash), true);
            Entry existing = findChild(parent, leaf);
            if (existing != null && existing.directory) throw new IOException("A directory already has this name");
            ContentResolver resolver = getContext().getContentResolver();
            Uri file = existing == null ? DocumentsContract.createDocument(resolver, parent, "application/json", leaf) : existing.uri;
            if (file == null) throw new IOException("Failed to create file");
            try (OutputStream output = resolver.openOutputStream(file, "wt")) {
                if (output == null) throw new IOException("Failed to open file for writing");
                output.write(data.getBytes(StandardCharsets.UTF_8));
            } catch (Exception error) {
                if (existing == null) {
                    try { DocumentsContract.deleteDocument(resolver, file); }
                    catch (Exception ignored) { }
                }
                throw error;
            }
            return new JSObject();
        });
    }

    /** Delete a graph file from the authorized tree. */
    @PluginMethod
    public void deleteFile(PluginCall call) {
        withDirectory(call, root -> {
            String fileName = call.getString("fileName", "");
            if (!fileName.toLowerCase(Locale.ROOT).endsWith(".json")) throw new IOException("A graph file name is required");
            Entry file = findFile(root, fileName);
            if (file != null && !DocumentsContract.deleteDocument(getContext().getContentResolver(), file.uri)) {
                throw new IOException("Delete failed");
            }
            return new JSObject();
        });
    }

    @PluginMethod
    public void createDirectory(PluginCall call) {
        withDirectory(call, root -> {
            findDirectory(root, call.getString("directory", ""), true);
            return new JSObject();
        });
    }
}
