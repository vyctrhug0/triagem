package br.pessoal.triagem;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Iterator;

/** Busca versoes novas da interface. Java puro, para poder ser testado fora do Android. */
class Updater {
    static final int NATIVE = 2;
    static final int MAX = 5 * 1024 * 1024;

    private final File root;
    private final String base;
    private final int embedded;

    Updater(File root, String base, int embedded) {
        this.root = root;
        this.base = base;
        this.embedded = embedded;
    }

    /** Versao baixada, completa e nao reprovada mais recente; 0 = usar a que veio no APK. */
    synchronized int current() {
        int best = 0;
        File[] all = root.listFiles();
        if (all != null) for (File f : all) {
            if (!f.isDirectory() || !f.getName().matches("[0-9]{1,8}")) continue;
            int v = Integer.parseInt(f.getName());
            if (v > embedded && v > best && !bad(v).exists() && new File(f, "index.html").isFile()) best = v;
        }
        return best;
    }

    File dir(int v) {
        return new File(root, String.valueOf(v));
    }

    private File bad(int v) {
        return new File(root, v + ".falhou");
    }

    synchronized void markBad(int v) throws IOException {
        root.mkdirs();
        new FileOutputStream(bad(v)).close();
    }

    /** @return versao nova pronta para uso, 0 se nada mudou, -1 se a novidade exige um APK novo */
    synchronized int check() throws Exception {
        byte[] raw = get("version.json");
        JSONObject j = new JSONObject(new String(raw, "UTF-8"));
        int v = j.getInt("versao");
        if (v <= Math.max(embedded, current()) || bad(v).exists()) return 0;
        if (j.getInt("minNativo") > NATIVE) return -1;
        JSONObject files = j.getJSONObject("arquivos");
        if (!files.has("index.html")) throw new IOException("Versao sem index.html");
        File tmp = new File(root, v + ".tmp");
        wipe(tmp);
        if (!tmp.mkdirs()) throw new IOException("Sem espaco para a atualizacao");
        try {
            write(new File(tmp, "version.json"), raw);
            for (Iterator<?> it = files.keys(); it.hasNext(); ) {
                String name = (String) it.next();
                if (!name.matches("[a-z0-9_-]+\\.[a-z0-9]+")) throw new IOException("Nome invalido: " + name);
                byte[] data = get(name);
                if (!sha(data).equalsIgnoreCase(files.getString(name))) throw new IOException("Arquivo incompleto: " + name);
                write(new File(tmp, name), data);
            }
            wipe(dir(v));
            if (!tmp.renameTo(dir(v))) throw new IOException("Nao consegui gravar a atualizacao");
        } finally {
            wipe(tmp);
        }
        return v;
    }

    private byte[] get(String name) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + name + "?t=" + System.currentTimeMillis()).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        try {
            if (c.getResponseCode() != 200) throw new IOException("GitHub respondeu " + c.getResponseCode());
            InputStream in = c.getInputStream();
            return read(in);
        } finally {
            c.disconnect();
        }
    }

    static byte[] read(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            int n;
            while ((n = in.read(b)) > 0) {
                o.write(b, 0, n);
                if (o.size() > MAX) throw new IOException("Arquivo grande demais");
            }
            return o.toByteArray();
        } finally {
            in.close();
        }
    }

    static byte[] read(File f) throws IOException {
        return read(new FileInputStream(f));
    }

    private static void write(File f, byte[] d) throws IOException {
        FileOutputStream o = new FileOutputStream(f);
        try {
            o.write(d);
            o.getFD().sync();
        } finally {
            o.close();
        }
    }

    private static String sha(byte[] d) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte x : MessageDigest.getInstance("SHA-256").digest(d)) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }

    private static void wipe(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) wipe(x);
        f.delete();
    }
}
