package dev.mystro.bot;

import java.io.BufferedInputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.OpenOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.FileAttribute;
import java.util.zip.GZIPInputStream;

final class TarGz {
    private TarGz() {
    }

    static void extract(Path archive, Path dest) throws IOException {
        Files.createDirectories(dest, new FileAttribute[0]);
        try (InputStream raw = Files.newInputStream(archive, new OpenOption[0]);
             GZIPInputStream gz = new GZIPInputStream(new BufferedInputStream(raw));){
            byte[] header = new byte[512];
            String pendingName = null;
            String pendingPaxPath = null;
            while (TarGz.readFully(gz, header)) {
                Path target;
                if (TarGz.isZeroBlock(header)) {
                    break;
                }
                Object name = TarGz.readString(header, 0, 100);
                long size = TarGz.readOctal(header, 124, 12);
                char type = (char)(header[156] & 0xFF);
                String prefix = TarGz.readString(header, 345, 155);
                byte[] data = new byte[(int)size];
                int read = 0;
                while ((long)read < size) {
                    int n = gz.read(data, read, (int)size - read);
                    if (n < 0) {
                        throw new EOFException("truncated tar entry");
                    }
                    read += n;
                }
                TarGz.skipPadding(gz, size);
                if (type == 'L') {
                    pendingName = new String(data, StandardCharsets.UTF_8).replace("\u0000", "").trim();
                    continue;
                }
                if (type == 'x') {
                    pendingPaxPath = TarGz.parsePaxPath(data);
                    continue;
                }
                if (type == 'g') continue;
                if (pendingPaxPath != null) {
                    name = pendingPaxPath;
                    pendingPaxPath = null;
                } else if (pendingName != null) {
                    name = pendingName;
                    pendingName = null;
                } else if (!prefix.isEmpty()) {
                    name = prefix + "/" + (String)name;
                }
                if (!(target = dest.resolve((String)name).normalize()).startsWith(dest)) continue;
                if (type == '5') {
                    Files.createDirectories(target, new FileAttribute[0]);
                    continue;
                }
                if (type != '0' && type != '\u0000' && type != '7') continue;
                Files.createDirectories(target.getParent(), new FileAttribute[0]);
                Files.write(target, data, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            }
        }
    }

    private static String parsePaxPath(byte[] data) {
        int space;
        String text = new String(data, StandardCharsets.UTF_8);
        int idx = 0;
        while (idx < text.length() && (space = text.indexOf(32, idx)) >= 0) {
            int len;
            try {
                len = Integer.parseInt(text.substring(idx, space));
            }
            catch (NumberFormatException e) {
                break;
            }
            int end = Math.min(text.length(), idx + len);
            String record = text.substring(space + 1, end);
            if (record.startsWith("path=")) {
                return record.substring(5).trim();
            }
            idx = end;
        }
        return null;
    }

    private static boolean readFully(InputStream in, byte[] buf) throws IOException {
        int n;
        for (int read = 0; read < buf.length; read += n) {
            n = in.read(buf, read, buf.length - read);
            if (n >= 0) continue;
            return read > 0;
        }
        return true;
    }

    private static boolean isZeroBlock(byte[] b) {
        for (byte value : b) {
            if (value == 0) continue;
            return false;
        }
        return true;
    }

    private static void skipPadding(InputStream in, long size) throws IOException {
        long pad = (512L - size % 512L) % 512L;
        for (long i = 0L; i < pad; ++i) {
            if (in.read() >= 0) continue;
            return;
        }
    }

    private static String readString(byte[] b, int off, int len) {
        int end;
        for (end = off; end < off + len && b[end] != 0; ++end) {
        }
        return new String(b, off, end - off, StandardCharsets.UTF_8);
    }

    private static long readOctal(byte[] b, int off, int len) {
        long value = 0L;
        for (int i = off; i < off + len; ++i) {
            int c = b[i] & 0xFF;
            if (c == 0 || c == 32 || c < 48 || c > 55) continue;
            value = value * 8L + (long)(c - 48);
        }
        return value;
    }
}
