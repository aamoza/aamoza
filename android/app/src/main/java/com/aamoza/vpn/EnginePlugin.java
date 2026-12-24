package com.aamoza.vpn;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.VpnService;
import android.os.Build;
import android.text.TextUtils;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import io.nekohasekai.libbox.CommandClient;
import io.nekohasekai.libbox.CommandClientHandler;
import io.nekohasekai.libbox.CommandClientOptions;
import io.nekohasekai.libbox.Libbox;
import io.nekohasekai.libbox.LogEntry;
import io.nekohasekai.libbox.LogIterator;
import io.nekohasekai.libbox.StatusMessage;

/**
 * Capacitor bridge to the real sing-box engine (libbox).
 *
 * JS contract (src/utils/vpnBridge.ts):
 *   connect({config, profileName, core}) / stop() / status() / logs()
 *   pingHosts({targets, timeoutMs, concurrency})
 *   speedTest({downloadBytes, uploadBytes})
 *   fetchSubscription({url})
 *   ensureNotificationPermission()
 */
@CapacitorPlugin(name = "AamozaVpn")
public class EnginePlugin extends Plugin {

    public static final int REQ_VPN_CONSENT = 0x4A21;

    private static final int MAX_LOG_LINES = 400;
    private static final java.util.ArrayDeque<String> LOG_RING = new java.util.ArrayDeque<>();

    private static PluginCall pendingConsentCall;
    private static EnginePlugin instance;

    private CommandClient statusClient;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String config = call.getString("config");
        if (TextUtils.isEmpty(config)) {
            call.reject("engine config is empty");
            return;
        }

        org.json.JSONObject parsed;
        try {
            parsed = new org.json.JSONObject(config);
        } catch (Exception e) {
            call.reject("engine config is not valid JSON: " + e.getMessage());
            return;
        }
        try {
            parsed.put("_aamoza_profile", call.getString("profileName", ""));
        } catch (Exception ignore) {
            // cosmetic
        }

        // Validate the config through the real engine before committing.
        try {
            Libbox.checkConfig(parsed.toString());
        } catch (Exception e) {
            call.reject("engine rejected the config: " + e.getMessage());
            return;
        }

        try {
            File dir = getContext().getFilesDir();
            if (!dir.exists()) {
                dir.mkdirs();
            }
            try (FileOutputStream out = new FileOutputStream(new File(dir, "engine-config.json"))) {
                out.write(parsed.toString().getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            call.reject("cannot write engine config: " + e.getMessage());
            return;
        }

        appendLog("starting engine profile: " + call.getString("profileName", ""));
        Intent consent = VpnService.prepare(getActivity());
        if (consent != null) {
            pendingConsentCall = call;
            try {
                getActivity().startActivityForResult(consent, REQ_VPN_CONSENT);
            } catch (Exception e) {
                pendingConsentCall = null;
                call.reject("cannot open VPN consent dialog: " + e.getMessage());
            }
        } else {
            launchEngine(call);
        }
    }

    private void launchEngine(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), BoxVpnService.class);
            intent.setAction(BoxVpnService.ACTION_START);
            ContextCompat.startForegroundService(getContext(), intent);
            startStatusClient();
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("state", "connecting");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("failed to start VPN service: " + e.getMessage());
        }
    }

    /** Called by MainActivity when the VPN consent dialog closes. */
    public static void onVpnConsentResult(int resultCode) {
        PluginCall call = pendingConsentCall;
        pendingConsentCall = null;
        if (call == null) {
            return;
        }
        if (resultCode == android.app.Activity.RESULT_OK) {
            EnginePlugin self = instance;
            if (self != null) {
                self.launchEngine(call);
            } else {
                call.reject("plugin not loaded");
            }
        } else {
            EngineState.markError("VPN permission denied by user");
            call.reject("VPN permission denied by user");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopStatusClient();
        try {
            Intent intent = new Intent(getContext(), BoxVpnService.class);
            intent.setAction(BoxVpnService.ACTION_STOP);
            ContextCompat.startForegroundService(getContext(), intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("state", "disconnected");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("failed to stop VPN service: " + e.getMessage());
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(buildStatusObject());
    }

    @PluginMethod
    public void logs(PluginCall call) {
        synchronized (LOG_RING) {
            JSArray lines = new JSArray();
            for (String line : LOG_RING) {
                lines.put(line);
            }
            JSObject result = new JSObject();
            result.put("lines", lines);
            call.resolve(result);
        }
    }

    public static void appendEngineLog(String message) {
        if (message == null || message.isEmpty()) {
            return;
        }
        synchronized (LOG_RING) {
            LOG_RING.addLast(message);
            while (LOG_RING.size() > MAX_LOG_LINES) {
                LOG_RING.removeFirst();
            }
        }
    }

    private JSObject buildStatusObject() {
        Object[] snap = EngineState.snapshot();
        JSObject o = new JSObject();
        o.put("state", String.valueOf(snap[0]));
        o.put("profileLabel", String.valueOf(snap[1]));
        o.put("lastError", String.valueOf(snap[2]));
        o.put("connectedSinceMs", ((Number) snap[3]).longValue());
        o.put("txRate", ((Number) snap[4]).longValue());
        o.put("rxRate", ((Number) snap[5]).longValue());
        o.put("txBytes", ((Number) snap[6]).longValue());
        o.put("rxBytes", ((Number) snap[7]).longValue());
        o.put("connectionsIn", ((Number) snap[8]).intValue());
        o.put("connectionsOut", ((Number) snap[9]).intValue());
        o.put("startedAtMs", ((Number) snap[10]).longValue());
        o.put("engineAlive", "connected".equals(String.valueOf(snap[0])));
        return o;
    }

    private void startStatusClient() {
        stopStatusClient();
        try {
            CommandClientOptions options = new CommandClientOptions();
            options.setStatusInterval(1000L);
            options.addCommand(Libbox.CommandStatus);
            options.addCommand(Libbox.CommandLog);
            statusClient = new CommandClient(new CommandClientHandler() {
                @Override
                public void writeStatus(StatusMessage message) {
                    EngineState.updateTraffic(
                            message.getUplink(),
                            message.getDownlink(),
                            message.getUplinkTotal(),
                            message.getDownlinkTotal(),
                            message.getConnectionsIn(),
                            message.getConnectionsOut());
                    notifyStatus();
                }

                @Override
                public void writeServiceStatus(io.nekohasekai.libbox.ServiceStatusMessage message) {
                    int status = message.getStatus();
                    if (status == 1) {
                        EngineState.setState("connecting");
                    } else if (status == 2) {
                        EngineState.markConnected();
                    } else if (status == 3) {
                        EngineState.setState("disconnected");
                    }
                    io.nekohasekai.libbox.ApiError err = message.getApiError();
                    if (err != null && err.getMessage() != null && !err.getMessage().isEmpty()) {
                        EngineState.markError(err.getMessage());
                    }
                    notifyStatus();
                }

                @Override
                public void connected() {
                    EngineState.markConnected();
                    notifyStatus();
                }

                @Override
                public void disconnected(String message) {
                    EngineState.markDisconnected(message == null ? "" : message);
                    notifyStatus();
                }

                @Override
                public void clearLogs() {
                    synchronized (LOG_RING) {
                        LOG_RING.clear();
                    }
                }

                @Override
                public void writeLogs(LogIterator messageList) {
                    while (messageList.hasNext()) {
                        LogEntry entry = messageList.next();
                        String line = entry.getMessage();
                        if (line != null && !line.isEmpty()) {
                            appendLog(line);
                        }
                    }
                }

                @Override
                public void initializeClashMode(io.nekohasekai.libbox.StringIterator modeList, String currentMode) {
                    // clash mode switching not exposed in v1 UI
                }

                @Override
                public void updateClashMode(String newMode) {
                    // not exposed
                }

                @Override
                public void setDefaultLogLevel(int level) {
                    // default log level managed by engine
                }

                @Override
                public void writeGroups(io.nekohasekai.libbox.OutboundGroupIterator message) {
                    // outbound groups not exposed in v1 UI
                }

                @Override
                public void writeConnectionEvents(io.nekohasekai.libbox.ConnectionEvents events) {
                    // connection events not exposed in v1 UI
                }
            }, options);
            statusClient.connect();
        } catch (Throwable t) {
            appendLog("status client: " + t.getMessage());
        }
    }

    private void stopStatusClient() {
        if (statusClient != null) {
            try {
                statusClient.disconnect();
            } catch (Throwable ignore) {
                // not connected
            }
            try {
                statusClient.serviceClose();
            } catch (Throwable ignore) {
                // no service session
            }
            statusClient = null;
        }
    }

    private void notifyStatus() {
        EnginePlugin self = instance;
        if (self != null) {
            try {
                self.notifyListeners("engineStatus", self.buildStatusObject());
            } catch (Throwable ignore) {
                // bridge not ready
            }
        }
    }

    private void appendLog(String message) {
        appendEngineLog(message);
    }

    @PluginMethod
    public void pingHosts(PluginCall call) {
        JSArray targets = call.getArray("targets");
        if (targets == null || targets.length() == 0) {
            call.reject("no probe targets supplied");
            return;
        }
        int timeoutMs = call.getInt("timeoutMs", 5000);
        int concurrency = Math.max(1, Math.min(32, call.getInt("concurrency", 8)));

        List<JSObject> items;
        try {
            items = targets.toList();
        } catch (Exception e) {
            call.reject("bad targets payload: " + e.getMessage());
            return;
        }

        ExecutorService pool = Executors.newFixedThreadPool(concurrency);
        List<Future<JSObject>> futures = new ArrayList<>();
        for (JSObject t : items) {
            futures.add(pool.submit(new ProbeTask(t, timeoutMs)));
        }

        JSArray results = new JSArray();
        try {
            for (Future<JSObject> f : futures) {
                results.put(f.get(timeoutMs * 3L + 2000L, TimeUnit.MILLISECONDS));
            }
        } catch (Exception e) {
            pool.shutdownNow();
            call.reject("probe failed: " + e.getMessage());
            return;
        }
        pool.shutdown();

        JSObject out = new JSObject();
        out.put("results", results);
        call.resolve(out);
    }

    /** Real layered probe: TCP connect + optional TLS handshake + HTTP HEAD. */
    private static final class ProbeTask implements Callable<JSObject> {
        private final JSObject target;
        private final int timeoutMs;

        ProbeTask(JSObject target, int timeoutMs) {
            this.target = target;
            this.timeoutMs = timeoutMs;
        }

        private Object getQuiet(String key) {
            try {
                return target.get(key);
            } catch (Exception e) {
                return null;
            }
        }

        private String str(String key, String def) {
            Object v = getQuiet(key);
            return v instanceof String && !TextUtils.isEmpty((String) v) ? (String) v : def;
        }

        private double num(String key, double def) {
            Object v = getQuiet(key);
            return v instanceof Number ? ((Number) v).doubleValue() : def;
        }

        private boolean bool(String key, boolean def) {
            Object v = getQuiet(key);
            return v instanceof Boolean ? (Boolean) v : def;
        }

        @Override
        public JSObject call() {
            JSObject r = new JSObject();
            String id = str("id", "");
            String label = str("label", "");
            String host = str("host", "");
            int port = (int) num("port", 443);
            String sni = str("sni", host);
            boolean tls = bool("tls", port != 80 && port != 8080);
            boolean httpHead = bool("httpHead", true);

            r.put("id", id);
            r.put("label", label);
            r.put("host", host);
            r.put("port", port);
            r.put("method", httpHead ? "https" : (tls ? "tls" : "tcp"));
            r.put("alpn", JSONObject.NULL);
            r.put("serverHeader", JSONObject.NULL);
            r.put("httpCode", JSONObject.NULL);
            r.put("tlsMs", JSONObject.NULL);
            r.put("tcpMs", JSONObject.NULL);
            r.put("rttMs", JSONObject.NULL);
            r.put("challengeDetected", false);

            String resolvedIp;
            try {
                java.net.InetAddress addr = java.net.InetAddress.getByName(host);
                resolvedIp = addr.getHostAddress();
            } catch (Exception e) {
                r.put("resolvedIp", JSONObject.NULL);
                r.put("status", "error");
                r.put("error", "DNS: " + e.getMessage());
                r.put("checkedAt", java.time.Instant.now().toString());
                return r;
            }
            r.put("resolvedIp", resolvedIp);

            long total = 0;
            Socket socket = new Socket();
            try {
                long t0 = System.currentTimeMillis();
                socket.connect(new InetSocketAddress(resolvedIp, port), timeoutMs);
                long tcpMs = System.currentTimeMillis() - t0;
                total += tcpMs;
                r.put("tcpMs", tcpMs);

                if (tls) {
                    long t1 = System.currentTimeMillis();
                    javax.net.ssl.SSLContext ctx = javax.net.ssl.SSLContext.getInstance("TLS");
                    ctx.init(null, null, null);
                    javax.net.ssl.SSLSocketFactory factory = ctx.getSocketFactory();
                    javax.net.ssl.SSLSocket ssl = (javax.net.ssl.SSLSocket) factory.createSocket(
                            socket, sni, port, true);
                    ssl.setSoTimeout(timeoutMs);
                    ssl.startHandshake();
                    long tlsMs = System.currentTimeMillis() - t1;
                    total += tlsMs;
                    r.put("tlsMs", tlsMs);

                    if (httpHead) {
                        long t2 = System.currentTimeMillis();
                        String request = "HEAD / HTTP/1.1\r\n"
                                + "Host: " + sni + "\r\n"
                                + "User-Agent: AamozaVPN/2.0\r\n"
                                + "Connection: close\r\n\r\n";
                        java.io.OutputStream os = ssl.getOutputStream();
                        os.write(request.getBytes(StandardCharsets.UTF_8));
                        os.flush();

                        BufferedReader reader = new BufferedReader(
                                new InputStreamReader(ssl.getInputStream(), StandardCharsets.UTF_8));
                        String statusLine = reader.readLine();
                        String server = null;
                        String line;
                        int code = -1;
                        if (statusLine != null && statusLine.startsWith("HTTP/")) {
                            String[] parts = statusLine.split(" ");
                            if (parts.length >= 2) {
                                try {
                                    code = Integer.parseInt(parts[1]);
                                } catch (NumberFormatException ignore) {
                                    code = -1;
                                }
                            }
                        }
                        int headerBudget = 64;
                        while ((line = reader.readLine()) != null && headerBudget-- > 0) {
                            String lower = line.toLowerCase();
                            if (lower.startsWith("server:")) {
                                server = line.substring(7).trim();
                            }
                            if (lower.startsWith("cf-mitigated:")) {
                                r.put("challengeDetected", true);
                            }
                        }
                        long httpMs = System.currentTimeMillis() - t2;
                        total += httpMs;

                        r.put("httpCode", code >= 0 ? code : JSONObject.NULL);
                        r.put("serverHeader", server);
                        boolean challenge = code == 403 || code == 406 || code == 503
                                || code == 521 || code == 522 || code == 530
                                || Boolean.TRUE.equals(r.opt("challengeDetected"));
                        r.put("challengeDetected", challenge);

                        if (statusLine == null) {
                            r.put("status", "blocked");
                            r.put("error", "empty HTTP response");
                        } else if (challenge) {
                            r.put("status", "challenge");
                            r.put("error", null);
                        } else if (code >= 200 && code < 500) {
                            r.put("status", "healthy");
                            r.put("error", null);
                        } else {
                            r.put("status", "blocked");
                            r.put("error", "HTTP " + code);
                        }
                    } else {
                        r.put("status", "healthy");
                        r.put("error", null);
                    }
                } else {
                    r.put("status", "healthy");
                    r.put("error", null);
                }

                r.put("rttMs", total);
            } catch (java.net.SocketTimeoutException e) {
                r.put("status", "timeout");
                r.put("error", "timeout after " + timeoutMs + "ms");
                r.put("rttMs", JSONObject.NULL);
            } catch (javax.net.ssl.SSLHandshakeException e) {
                r.put("status", "blocked");
                r.put("error", "TLS handshake: " + e.getMessage());
            } catch (java.net.ConnectException e) {
                r.put("status", "blocked");
                r.put("error", e.getMessage());
            } catch (Exception e) {
                r.put("status", "error");
                r.put("error", e.getMessage());
            } finally {
                try {
                    socket.close();
                } catch (Exception ignore) {
                    // closed
                }
                r.put("checkedAt", java.time.Instant.now().toString());
            }
            return r;
        }
    }

    @PluginMethod
    public void speedTest(PluginCall call) {
        int downloadBytes = Math.min(Math.max(call.getInt("downloadBytes", 25_000_000), 1_000_000), 250_000_000);
        int uploadBytes = Math.min(Math.max(call.getInt("uploadBytes", 5_000_000), 500_000), 100_000_000);

        ExecutorService pool = Executors.newSingleThreadExecutor();
        Future<JSObject> future = pool.submit(() -> runSpeedTest(downloadBytes, uploadBytes));
        JSObject out;
        try {
            out = future.get(180L, TimeUnit.SECONDS);
        } catch (Exception e) {
            pool.shutdownNow();
            call.reject("speed test failed: " + e.getMessage());
            return;
        }
        pool.shutdown();
        call.resolve(out);
    }

    private static JSObject runSpeedTest(int downloadBytes, int uploadBytes) {
        JSObject out = new JSObject();
        double downMbps = 0;
        double upMbps = 0;
        long downBytes = 0;
        long upBytes = 0;

        try {
            java.net.URL url = new java.net.URL("https://speed.cloudflare.com/__down?bytes=" + downloadBytes);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "AamozaVPN/2.0");
            long t0 = System.currentTimeMillis();
            byte[] buf = new byte[64 * 1024];
            try (InputStream in = conn.getInputStream()) {
                int n;
                while ((n = in.read(buf)) > 0 && downBytes < downloadBytes) {
                    downBytes += n;
                }
            }
            long ms = System.currentTimeMillis() - t0;
            if (ms > 100 && downBytes > 0) {
                downMbps = (downBytes * 8d) / (ms / 1000d) / 1_000_000d;
            }
            conn.disconnect();
        } catch (Exception ignore) {
            // reported as null
        }

        try {
            java.net.URL url = new java.net.URL("https://speed.cloudflare.com/__up");
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(60000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("User-Agent", "AamozaVPN/2.0");
            conn.setRequestProperty("Content-Type", "application/octet-stream");
            byte[] payload = new byte[32 * 1024];
            new java.util.Random().nextBytes(payload);
            long t0 = System.currentTimeMillis();
            try (java.io.OutputStream os = conn.getOutputStream()) {
                long written = 0;
                while (written < uploadBytes) {
                    os.write(payload);
                    written += payload.length;
                }
                os.flush();
            }
            try (InputStream resp = conn.getInputStream()) {
                byte[] b = new byte[512];
                while (resp.read(b) > 0) {
                    // drain
                }
            }
            long ms = System.currentTimeMillis() - t0;
            if (ms > 100) {
                upMbps = (uploadBytes * 8d) / (ms / 1000d) / 1_000_000d;
            }
            upBytes = uploadBytes;
            conn.disconnect();
        } catch (Exception ignore) {
            // reported as null
        }

        out.put("downloadMbps", downMbps > 0 ? Math.round(downMbps * 100d) / 100d : JSONObject.NULL);
        out.put("uploadMbps", upMbps > 0 ? Math.round(upMbps * 100d) / 100d : JSONObject.NULL);
        out.put("bytesDownloaded", downBytes);
        out.put("bytesUploaded", upBytes);
        return out;
    }

    @PluginMethod
    public void listApps(PluginCall call) {
        try {
            android.content.pm.PackageManager pm = getContext().getPackageManager();
            Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            List<android.content.pm.ResolveInfo> resolved = pm.queryIntentActivities(launcher, 0);
            JSArray apps = new JSArray();
            for (android.content.pm.ResolveInfo info : resolved) {
                JSObject app = new JSObject();
                app.put("packageName", info.activityInfo.packageName);
                String label = info.loadLabel(pm) == null ? "" : String.valueOf(info.loadLabel(pm));
                app.put("label", label);
                apps.put(app);
            }
            JSObject result = new JSObject();
            result.put("apps", apps);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("listApps failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void fetchSubscription(PluginCall call) {
        String url = call.getString("url");
        if (TextUtils.isEmpty(url)) {
            call.reject("url is empty");
            return;
        }
        ExecutorService pool = Executors.newSingleThreadExecutor();
        Future<JSObject> future = pool.submit(() -> {
            JSObject out = new JSObject();
            HttpURLConnection conn = null;
            try {
                URL target = new URL(url);
                conn = (HttpURLConnection) target.openConnection();
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(20000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "AamozaVPN/2.0 (subscription)");
                int code = conn.getResponseCode();
                out.put("httpCode", code);
                if (code >= 200 && code < 400) {
                    try (InputStream in = conn.getInputStream();
                         java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream()) {
                        byte[] buf = new byte[8192];
                        int n;
                        int total = 0;
                        while ((n = in.read(buf)) > 0 && total < 8 * 1024 * 1024) {
                            bos.write(buf, 0, n);
                            total += n;
                        }
                        out.put("content", new String(bos.toByteArray(), StandardCharsets.UTF_8));
                    }
                } else {
                    out.put("error", "HTTP " + code);
                }
            } catch (Exception e) {
                out.put("error", e.getMessage() == null ? "fetch failed" : e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
            return out;
        });
        try {
            call.resolve(future.get(35L, TimeUnit.SECONDS));
        } catch (Exception e) {
            pool.shutdownNow();
            call.reject("fetchSubscription failed: " + e.getMessage());
        } finally {
            pool.shutdown();
        }
    }

    @PluginMethod
    public void ensureNotificationPermission(PluginCall call) {
        String permission = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.POST_NOTIFICATIONS : null;
        if (permission == null) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        boolean granted = ContextCompat.checkSelfPermission(getContext(), permission)
                == PackageManager.PERMISSION_GRANTED;
        if (!granted) {
            try {
                getActivity().requestPermissions(new String[]{permission}, 0x4A22);
            } catch (Exception ignore) {
                // UI unavailable
            }
        }
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }
}
