package br.pessoal.triagem;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Compilado contra a API 23 (a unica disponivel no ambiente de build). As chamadas
 * mais novas (lixeira, miniaturas) sao feitas por reflexao; todas sao API publica
 * no Android 11+, que e a versao minima deste app.
 */
public class MainActivity extends Activity {
    private static final Uri IMAGES = Uri.parse("content://media/external/images/media");
    private static final Uri VIDEOS = Uri.parse("content://media/external/video/media");
    private static final int REQ_PERM = 1;
    private static final int REQ_MEDIA = 2;

    /** Unico endereco que o app acessa na internet. */
    private static final String UPDATES = "https://raw.githubusercontent.com/vyctrhug0/triagem/main/app/";

    private WebView web;
    private Updater updater;
    private final Handler handler = new Handler();
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private volatile int running;
    private boolean ready, visible;
    private int pending; // versao baixada antes de a tela estar pronta para receber o aviso
    private long lastCheck;
    private final ExecutorService thumbs = Executors.newFixedThreadPool(3);
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile String scanResult = "[]";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(0xFF14211F);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setTextZoom(100);
        s.setAllowContentAccess(false);
        s.setAllowFileAccess(true); // para abrir a interface baixada
        s.setBlockNetworkLoads(true); // a interface nunca acessa a internet; so o Updater
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return true; // nunca sai da tela do app
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);
        updater = new Updater(new File(getFilesDir(), "web"), UPDATES, embeddedVersion());
        loadUi();
    }

    private int embeddedVersion() {
        try {
            return new JSONObject(new String(Updater.read(getAssets().open("version.json")), "UTF-8")).getInt("versao");
        } catch (Exception e) {
            return 0;
        }
    }

    private void loadUi() {
        running = updater.current();
        ready = false;
        web.loadUrl(running == 0 ? "file:///android_asset/index.html"
                : Uri.fromFile(new File(updater.dir(running), "index.html")).toString());
        handler.removeCallbacks(watchdog);
        if (running != 0) handler.postDelayed(watchdog, 20000);
    }

    /** Se uma versao baixada nao conseguir abrir, volta para a anterior e nao tenta de novo. */
    private final Runnable watchdog = new Runnable() {
        @Override
        public void run() {
            if (ready || web == null) return;
            if (!visible) {
                handler.postDelayed(this, 20000);
                return;
            }
            try {
                updater.markBad(running);
            } catch (IOException e) {
                return;
            }
            loadUi();
        }
    };

    private void checkUpdate(final boolean asked) {
        long now = System.currentTimeMillis();
        if (!asked && Math.abs(now - lastCheck) < 60000) return;
        lastCheck = now;
        net.execute(new Runnable() {
            @Override
            public void run() {
                int v = 0;
                String err = "";
                try {
                    v = updater.check();
                    // Ja baixada antes, mas a tela aberta ainda e a antiga.
                    if (v == 0 && updater.current() > running) v = updater.current();
                } catch (Throwable t) {
                    err = message(t);
                }
                final int found = v;
                final String error = err;
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (ready) js("onUpdate(" + found + "," + asked + "," + JSONObject.quote(error) + ")");
                        else pending = found;
                    }
                });
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        checkUpdate(false);
        js("window.onAppResume&&onAppResume()");
    }

    @Override
    protected void onPause() {
        visible = false;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(watchdog);
        net.shutdownNow();
        thumbs.shutdownNow();
        io.shutdown();
        web.destroy();
        web = null;
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack?onBack():false", new android.webkit.ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (code == REQ_PERM) js("onPerm()");
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == REQ_MEDIA) js("onMediaResult(" + (result == RESULT_OK) + ",'')");
    }

    private void js(final String code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) web.evaluateJavascript(code, null);
            }
        });
    }

    private boolean has(String perm) {
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    private static Uri uriOf(String key) {
        return ContentUris.withAppendedId(key.charAt(0) == 'v' ? VIDEOS : IMAGES,
                Long.parseLong(key.substring(1)));
    }

    private void query(Uri base, String kind, JSONArray out) throws Exception {
        boolean video = "v".equals(kind);
        ArrayList<String> cols = new ArrayList<String>();
        cols.add("_id");
        cols.add("_display_name");
        cols.add("bucket_display_name");
        cols.add("relative_path");
        cols.add("_size");
        cols.add("datetaken");
        cols.add("date_modified");
        if (video) cols.add("duration");
        Cursor c = getContentResolver().query(base, cols.toArray(new String[0]), "_size>0", null, null);
        if (c == null) throw new IllegalStateException("A galeria do Android nao respondeu");
        try {
            while (c.moveToNext()) {
                long taken = c.getLong(5);
                if (taken <= 0) taken = c.getLong(6) * 1000L;
                JSONArray r = new JSONArray();
                r.put(kind + c.getLong(0));
                r.put(c.isNull(1) ? "" : c.getString(1));
                r.put(c.isNull(2) ? "" : c.getString(2));
                r.put(c.isNull(3) ? "" : c.getString(3));
                r.put(c.getLong(4));
                r.put(taken);
                r.put(video ? c.getLong(7) : 0);
                out.put(r);
            }
        } finally {
            c.close();
        }
    }

    private static String message(Throwable t) {
        if (t instanceof InvocationTargetException && t.getCause() != null) t = t.getCause();
        return t.getClass().getSimpleName() + ": " + t.getMessage();
    }

    private class Bridge {
        @JavascriptInterface
        public String perm() {
            if (Build.VERSION.SDK_INT < 33)
                return has("android.permission.READ_EXTERNAL_STORAGE") ? "full" : "none";
            if (has("android.permission.READ_MEDIA_IMAGES") && has("android.permission.READ_MEDIA_VIDEO"))
                return "full";
            if (Build.VERSION.SDK_INT >= 34 && has("android.permission.READ_MEDIA_VISUAL_USER_SELECTED"))
                return "partial";
            return "none";
        }

        @JavascriptInterface
        public void askPerm() {
            final String[] p = Build.VERSION.SDK_INT < 33
                    ? new String[]{"android.permission.READ_EXTERNAL_STORAGE"}
                    : Build.VERSION.SDK_INT < 34
                    ? new String[]{"android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO"}
                    : new String[]{"android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO",
                    "android.permission.READ_MEDIA_VISUAL_USER_SELECTED"};
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    requestPermissions(p, REQ_PERM);
                }
            });
        }

        @JavascriptInterface
        public void openSettings() {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null)));
        }

        @JavascriptInterface
        public void scan() {
            io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        JSONArray out = new JSONArray();
                        query(IMAGES, "i", out);
                        query(VIDEOS, "v", out);
                        scanResult = out.toString();
                        js("onScan('')");
                    } catch (Throwable t) {
                        js("onScan(" + JSONObject.quote(message(t)) + ")");
                    }
                }
            });
        }

        @JavascriptInterface
        public String takeScan() {
            String r = scanResult;
            scanResult = "[]";
            return r;
        }

        @JavascriptInterface
        public void thumb(final String key, final int size, final int token) {
            thumbs.execute(new Runnable() {
                @Override
                public void run() {
                    String url = "";
                    try {
                        Bitmap bmp = (Bitmap) ContentResolver.class
                                .getMethod("loadThumbnail", Uri.class, Size.class, CancellationSignal.class)
                                .invoke(getContentResolver(), uriOf(key), new Size(size, size), null);
                        int big = Math.max(bmp.getWidth(), bmp.getHeight());
                        int max = size * 3 / 2;
                        if (big > max) {
                            bmp = Bitmap.createScaledBitmap(bmp, Math.max(1, bmp.getWidth() * max / big),
                                    Math.max(1, bmp.getHeight() * max / big), true);
                        }
                        ByteArrayOutputStream o = new ByteArrayOutputStream();
                        bmp.compress(Bitmap.CompressFormat.JPEG, 82, o);
                        url = "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
                    } catch (Throwable t) {
                        url = "";
                    }
                    js("onThumb(" + token + ",'" + url + "')");
                }
            });
        }

        /** op: "trash", "restore", "delete" ou "write" (pede permissao para alterar). O Android sempre mostra a propria confirmacao. */
        @JavascriptInterface
        public void media(final String op, String keysJson) {
            try {
                JSONArray a = new JSONArray(keysJson);
                ArrayList<Uri> uris = new ArrayList<Uri>();
                for (int i = 0; i < a.length(); i++) uris.add(uriOf(a.getString(i)));
                Class<?> store = Class.forName("android.provider.MediaStore");
                final PendingIntent pi;
                if ("write".equals(op)) {
                    pi = (PendingIntent) store.getMethod("createWriteRequest", ContentResolver.class, Collection.class)
                            .invoke(null, getContentResolver(), uris);
                } else if ("delete".equals(op)) {
                    pi = (PendingIntent) store.getMethod("createDeleteRequest", ContentResolver.class, Collection.class)
                            .invoke(null, getContentResolver(), uris);
                } else if ("trash".equals(op) || "restore".equals(op)) {
                    pi = (PendingIntent) store.getMethod("createTrashRequest", ContentResolver.class, Collection.class, boolean.class)
                            .invoke(null, getContentResolver(), uris, "trash".equals(op));
                } else {
                    throw new IllegalArgumentException(op);
                }
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            startIntentSenderForResult(pi.getIntentSender(), REQ_MEDIA, null, 0, 0, 0);
                        } catch (Throwable t) {
                            js("onMediaResult(false," + JSONObject.quote(message(t)) + ")");
                        }
                    }
                });
            } catch (Throwable t) {
                js("onMediaResult(false," + JSONObject.quote(message(t)) + ")");
            }
        }

        /** A interface avisa que abriu bem; sem isso, a versao baixada e descartada. */
        @JavascriptInterface
        public void ready() {
            handler.post(new Runnable() {
                @Override
                public void run() {
                    ready = true;
                    if (pending != 0) js("onUpdate(" + pending + ",false,'')");
                    pending = 0;
                }
            });
        }

        @JavascriptInterface
        public String version() {
            try {
                return new String(running == 0 ? Updater.read(getAssets().open("version.json"))
                        : Updater.read(new File(updater.dir(running), "version.json")), "UTF-8");
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void checkNow() {
            checkUpdate(true);
        }

        @JavascriptInterface
        public void applyUpdate() {
            handler.post(new Runnable() {
                @Override
                public void run() {
                    if (web != null) loadUi();
                }
            });
        }

        /** Move arquivos ja liberados por media("write") para um album. Ainda sem uso na interface. */
        @JavascriptInterface
        public void move(final String keysJson, final String folder) {
            io.execute(new Runnable() {
                @Override
                public void run() {
                    int n = 0;
                    String err = "";
                    try {
                        if (!folder.matches("(DCIM|Pictures)/[^/]+(/[^/]+)*/") || folder.contains(".."))
                            throw new IllegalArgumentException("Pasta invalida");
                        JSONArray a = new JSONArray(keysJson);
                        for (int i = 0; i < a.length(); i++) {
                            ContentValues cv = new ContentValues();
                            cv.put("relative_path", folder);
                            n += getContentResolver().update(uriOf(a.getString(i)), cv, null, null);
                        }
                    } catch (Throwable t) {
                        err = message(t);
                    }
                    js("window.onMoved&&onMoved(" + n + "," + JSONObject.quote(err) + ")");
                }
            });
        }

        /** Abre o compartilhar do Android; quem escolhe o destino e o usuario. */
        @JavascriptInterface
        public boolean share(String keysJson) {
            try {
                JSONArray a = new JSONArray(keysJson);
                ArrayList<Uri> uris = new ArrayList<Uri>();
                for (int i = 0; i < a.length(); i++) uris.add(uriOf(a.getString(i)));
                Intent i = new Intent(Intent.ACTION_SEND_MULTIPLE);
                i.setType("*/*");
                i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(i, null));
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean open(String key) {
            try {
                Uri u = uriOf(key);
                String type = getContentResolver().getType(u);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(u, type != null ? type : key.charAt(0) == 'v' ? "video/*" : "image/*");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(i);
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public String load() {
            File f = new File(getFilesDir(), "estado.json");
            if (!f.exists()) return "";
            try {
                FileInputStream in = new FileInputStream(f);
                try {
                    ByteArrayOutputStream o = new ByteArrayOutputStream();
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
                    return o.toString("UTF-8");
                } finally {
                    in.close();
                }
            } catch (Exception e) {
                return "!" + message(e);
            }
        }

        /** Grava em arquivo temporario e troca, para nunca deixar o estado pela metade. */
        @JavascriptInterface
        public boolean save(String json) {
            File tmp = new File(getFilesDir(), "estado.tmp");
            try {
                FileOutputStream o = new FileOutputStream(tmp);
                try {
                    o.write(json.getBytes("UTF-8"));
                    o.getFD().sync();
                } finally {
                    o.close();
                }
                return tmp.renameTo(new File(getFilesDir(), "estado.json"));
            } catch (Exception e) {
                return false;
            }
        }
    }
}
