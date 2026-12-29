package com.nodespace.app;

import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructStat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;

@CapacitorPlugin(name = "GraphStorage")
public class GraphStoragePlugin extends Plugin {
    @PluginMethod
    public void move(PluginCall call) {
        try {
            File root = new File(getContext().getFilesDir().getCanonicalFile(), "graphs");
            File source = resolveGraphPath(root, call.getString("from"));
            File target = resolveGraphPath(root, call.getString("to"));
            moveWithoutReplacement(source, target);
            call.resolve();
        } catch (IOException | ErrnoException error) {
            call.reject(error.getMessage());
        }
    }

    private static File resolveGraphPath(File root, String relative) throws IOException {
        if (relative == null || relative.indexOf('\\') >= 0 || relative.indexOf(':') >= 0
            || relative.chars().anyMatch(Character::isISOControl)) {
            throw new IOException("Invalid file path");
        }
        for (String part : relative.split("/", -1)) {
            if (part.isEmpty() || part.equals(".") || part.equals("..")) {
                throw new IOException("Invalid file path");
            }
        }
        File path = new File(root, relative);
        File parent = path.getParentFile();
        if (!parent.equals(parent.getCanonicalFile())) throw new IOException("Invalid file path");
        return path;
    }

    private static StructStat stat(File path) throws ErrnoException {
        try {
            return Os.lstat(path.getPath());
        } catch (ErrnoException error) {
            if (error.errno == OsConstants.ENOENT) return null;
            throw error;
        }
    }

    private static boolean matches(StructStat original, File path) throws ErrnoException {
        StructStat current = stat(path);
        return current != null && OsConstants.S_ISREG(current.st_mode)
            && current.st_dev == original.st_dev && current.st_ino == original.st_ino;
    }

    private static synchronized void moveWithoutReplacement(File source, File target) throws IOException, ErrnoException {
        StructStat original = stat(source);
        if (original == null || !OsConstants.S_ISREG(original.st_mode)) throw new IOException("Source not found");
        if (source.equals(target)) return;

        // Linking in private app storage preserves the original bytes and rejects an occupied target.
        try {
            Os.link(source.getPath(), target.getPath());
        } catch (ErrnoException error) {
            if (error.errno == OsConstants.EEXIST) throw new IOException("Destination already exists", error);
            throw error;
        }

        try {
            if (!matches(original, target) || !matches(original, source)) throw new IOException("File changed during move");
            Os.remove(source.getPath());
        } catch (IOException | ErrnoException error) {
            try {
                if (!matches(original, source) || !matches(original, target)) throw new IOException("File changed");
                Os.remove(target.getPath());
            } catch (IOException | ErrnoException cleanupError) {
                throw new IOException(error.getMessage() + " (Unable to remove destination: " + cleanupError.getMessage() + ")", error);
            }
            throw error;
        }
    }
}
