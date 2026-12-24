package com.aamoza.vpn;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager.NameNotFoundException;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.NetworkInterface;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;

import io.nekohasekai.libbox.CommandServer;
import io.nekohasekai.libbox.CommandServerHandler;
import io.nekohasekai.libbox.ConnectionOwner;
import io.nekohasekai.libbox.InterfaceUpdateListener;
import io.nekohasekai.libbox.Libbox;
import io.nekohasekai.libbox.LocalDNSTransport;
import io.nekohasekai.libbox.NetworkInterfaceIterator;
import io.nekohasekai.libbox.PlatformInterface;
import io.nekohasekai.libbox.RoutePrefix;
import io.nekohasekai.libbox.RoutePrefixIterator;
import io.nekohasekai.libbox.StringBox;
import io.nekohasekai.libbox.StringIterator;
import io.nekohasekai.libbox.SystemProxyStatus;
import io.nekohasekai.libbox.TunOptions;
import io.nekohasekai.libbox.WIFIState;

/**
 * The real VPN engine: Android VpnService + embedded sing-box core (libbox).
 *
 * Flow: EnginePlugin writes the sing-box JSON config into filesDir, starts
 * this service; the service creates a CommandServer, hands it the platform
 * interface and runs startOrReloadService. libbox then calls openTun()
 * (we build the Android VPN interface and return the fd) and
 * autoDetectInterfaceControl() (we protect the core's sockets).
 */
public class BoxVpnService extends VpnService implements PlatformInterface, CommandServerHandler {

    public static final String ACTION_START = "com.aamoza.vpn.START";
    public static final String ACTION_STOP = "com.aamoza.vpn.STOP";

    private static final String TAG = "BoxVpnService";
    private static final String CHANNEL_ID = "aamoza_vpn_channel";
    private static final int NOTIFICATION_ID = 731;

    private CommandServer commandServer;
    private ParcelFileDescriptor tunPfd;
    private String configContent = "";
    private String profileLabel = "";
    private String notificationText = "Starting engine…";

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            stopEngine("user");
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification(notificationText));

        File configFile = new File(getFilesDir(), "engine-config.json");
        try {
            configContent = readFile(configFile);
            profileLabel = new org.json.JSONObject(configContent).optString("_aamoza_profile", "");
        } catch (Exception e) {
            EngineState.markError("bad engine config: " + e.getMessage());
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        EngineState.begin(profileLabel);
        notificationText = "Connecting · " + profileLabel;
        updateNotification();

        new Thread(() -> {
            try {
                commandServer = new CommandServer(this, this);
                commandServer.start();
                // Blocks until the service is stopped via closeService().
                commandServer.startOrReloadService(configContent, null);
            } catch (Exception e) {
                String message = e.getMessage() == null ? "engine start failed" : e.getMessage();
                Log.e(TAG, "engine failed", e);
                EngineState.markError(message);
                stopEngine("error");
                stopForeground(true);
                stopSelf();
            }
        }, "aamoza-engine").start();

        return START_STICKY;
    }

    void stopEngine(String reason) {
        try {
            if (commandServer != null) {
                commandServer.closeService();
            }
        } catch (Throwable ignore) {
            // not started
        }
        try {
            if (commandServer != null) {
                commandServer.close();
            }
        } catch (Throwable ignore) {
            // already closed
        }
        commandServer = null;
        if (tunPfd != null) {
            try {
                tunPfd.close();
            } catch (IOException ignore) {
                // closed
            }
            tunPfd = null;
        }
        EngineState.markStopped();
    }

    @Override
    public void onRevoke() {
        EngineState.markDisconnected("vpn revoked by system");
        stopEngine("revoked");
        stopForeground(true);
        stopSelf();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        stopEngine("destroyed");
        super.onDestroy();
    }

    @Override
    public int openTun(TunOptions options) throws Exception {
        if (prepare(this) != null) {
            throw new IllegalStateException("android: missing vpn permission");
        }

        VpnService.Builder builder = new VpnService.Builder()
                .setSession("Aamoza VPN")
                .setMtu(options.getMTU());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            builder.setMetered(false);
        }

        RoutePrefixIterator inet4Address = options.getInet4Address();
        while (inet4Address.hasNext()) {
            RoutePrefix prefix = inet4Address.next();
            builder.addAddress(prefix.address(), prefix.prefix());
        }

        RoutePrefixIterator inet6Address = options.getInet6Address();
        while (inet6Address.hasNext()) {
            RoutePrefix prefix = inet6Address.next();
            builder.addAddress(prefix.address(), prefix.prefix());
        }

        if (options.getAutoRoute()) {
            StringBox dnsServerAddress = options.getDNSServerAddress();
            if (dnsServerAddress != null && dnsServerAddress.getValue() != null
                    && !dnsServerAddress.getValue().isEmpty()) {
                builder.addDnsServer(dnsServerAddress.getValue());
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                RoutePrefixIterator inet4RouteAddress = options.getInet4RouteAddress();
                if (inet4RouteAddress.hasNext()) {
                    while (inet4RouteAddress.hasNext()) {
                        RoutePrefix prefix = inet4RouteAddress.next();
                        builder.addRoute(prefix.address(), prefix.prefix());
                    }
                } else if (options.getInet4Address().hasNext()) {
                    builder.addRoute("0.0.0.0", 0);
                }

                RoutePrefixIterator inet6RouteAddress = options.getInet6RouteAddress();
                if (inet6RouteAddress.hasNext()) {
                    while (inet6RouteAddress.hasNext()) {
                        RoutePrefix prefix = inet6RouteAddress.next();
                        builder.addRoute(prefix.address(), prefix.prefix());
                    }
                } else if (options.getInet6Address().hasNext()) {
                    builder.addRoute("::", 0);
                }

                RoutePrefixIterator inet4Exclude = options.getInet4RouteExcludeAddress();
                while (inet4Exclude.hasNext()) {
                    RoutePrefix prefix = inet4Exclude.next();
                    builder.excludeRoute(new android.net.IpPrefix(
                            java.net.InetAddress.getByName(prefix.address()), prefix.prefix()));
                }
                RoutePrefixIterator inet6Exclude = options.getInet6RouteExcludeAddress();
                while (inet6Exclude.hasNext()) {
                    RoutePrefix prefix = inet6Exclude.next();
                    builder.excludeRoute(new android.net.IpPrefix(
                            java.net.InetAddress.getByName(prefix.address()), prefix.prefix()));
                }
            } else {
                RoutePrefixIterator inet4Range = options.getInet4RouteRange();
                while (inet4Range.hasNext()) {
                    RoutePrefix prefix = inet4Range.next();
                    builder.addRoute(prefix.address(), prefix.prefix());
                }
                RoutePrefixIterator inet6Range = options.getInet6RouteRange();
                while (inet6Range.hasNext()) {
                    RoutePrefix prefix = inet6Range.next();
                    builder.addRoute(prefix.address(), prefix.prefix());
                }
            }

            StringIterator includePackage = options.getIncludePackage();
            if (includePackage != null) {
                while (includePackage.hasNext()) {
                    try {
                        builder.addAllowedApplication(includePackage.next());
                    } catch (NameNotFoundException e) {
                        Log.w(TAG, "addAllowedApplication failed", e);
                    }
                }
            }

            StringIterator excludePackage = options.getExcludePackage();
            if (excludePackage != null) {
                while (excludePackage.hasNext()) {
                    try {
                        builder.addDisallowedApplication(excludePackage.next());
                    } catch (NameNotFoundException e) {
                        Log.w(TAG, "addDisallowedApplication failed", e);
                    }
                }
            }
        }

        ParcelFileDescriptor pfd = builder.establish();
        if (pfd == null) {
            throw new IllegalStateException("android: the application is not prepared or is revoked");
        }
        tunPfd = pfd;
        EngineState.markConnected();
        notificationText = "Connected · " + profileLabel;
        updateNotification();
        return pfd.detachFd();
    }

    @Override
    public boolean usePlatformAutoDetectInterfaceControl() {
        return true;
    }

    @Override
    public void autoDetectInterfaceControl(int fd) {
        protect(fd);
    }

    @Override
    public boolean includeAllNetworks() {
        return false;
    }

    @Override
    public boolean underNetworkExtension() {
        return false;
    }

    @Override
    public LocalDNSTransport localDNSTransport() {
        return null;
    }

    @Override
    public WIFIState readWIFIState() {
        return null;
    }

    @Override
    public void clearDNSCache() {
        // no dns cache kept on the platform side
    }

    @Override
    public boolean useProcFS() {
        return false;
    }

    @Override
    public void sendNotification(io.nekohasekai.libbox.Notification notification) {
        String title = notification.getTitle() == null ? "" : notification.getTitle();
        String subtitle = notification.getSubtitle() == null ? "" : notification.getSubtitle();
        notificationText = subtitle.isEmpty() ? title : title + " · " + subtitle;
        updateNotification();
    }

    @Override
    public io.nekohasekai.libbox.StringIterator systemCertificates() {
        List<String> certs = new ArrayList<>();
        try {
            KeyStore keyStore = KeyStore.getInstance("AndroidCAStore");
            keyStore.load(null, null);
            Enumeration<String> aliases = keyStore.aliases();
            for (String alias : Collections.list(aliases)) {
                java.security.cert.Certificate cert = keyStore.getCertificate(alias);
                if (cert != null) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    out.write("-----BEGIN CERTIFICATE-----\n".getBytes());
                    out.write(Base64.getMimeEncoder(76, "\n".getBytes()).encode(cert.getEncoded()));
                    out.write("\n-----END CERTIFICATE-----\n".getBytes());
                    certs.add(new String(out.toByteArray()));
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "systemCertificates failed", e);
        }
        return new StringListIterator(certs);
    }

    @Override
    public NetworkInterfaceIterator getInterfaces() throws Exception {
        List<io.nekohasekai.libbox.NetworkInterface> list = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> nis = NetworkInterface.getNetworkInterfaces();
            for (NetworkInterface ni : Collections.list(nis)) {
                io.nekohasekai.libbox.NetworkInterface item = new io.nekohasekai.libbox.NetworkInterface();
                item.setName(ni.getName());
                item.setIndex(ni.getIndex());
                item.setMTU(ni.getMTU());
                List<String> addresses = new ArrayList<>();
                Enumeration<java.net.InetAddress> ia = ni.getInetAddresses();
                for (java.net.InetAddress a : Collections.list(ia)) {
                    String host = a.getHostAddress();
                    if (host != null && !host.isEmpty()) {
                        addresses.add(host);
                    }
                }
                item.setAddresses(new StringListIterator(addresses));
                list.add(item);
            }
        } catch (Exception e) {
            Log.w(TAG, "getInterfaces failed", e);
        }
        return new NetworkInterfaceListIterator(list);
    }

    @Override
    public void startDefaultInterfaceMonitor(InterfaceUpdateListener listener) throws Exception {
        try {
            NetworkInterface ni = findDefaultInterface();
            if (ni != null) {
                boolean isConstrained = false;
                boolean isExpensive = isExpensiveNetwork(ni);
                listener.updateDefaultInterface(ni.getName(), ni.getIndex(), isExpensive, isConstrained);
            }
        } catch (Exception e) {
            Log.w(TAG, "startDefaultInterfaceMonitor failed", e);
        }
    }

    @Override
    public void closeDefaultInterfaceMonitor(InterfaceUpdateListener listener) throws Exception {
        // periodic monitoring handled by sing-box resetNetwork() calls
    }

    @Override
    public ConnectionOwner findConnectionOwner(int ipProtocol, String sourceAddress, int sourcePort,
                                               String destinationAddress, int destinationPort) throws Exception {
        ConnectionOwner owner = new ConnectionOwner();
        owner.setUserId(android.os.Process.myUid());
        owner.setUserName(getPackageName());
        owner.setProcessPath(getPackageName());
        owner.setAndroidPackageName(getPackageName());
        return owner;
    }

    @Override
    public SystemProxyStatus getSystemProxyStatus() throws Exception {
        SystemProxyStatus status = new SystemProxyStatus();
        status.setAvailable(false);
        status.setEnabled(false);
        return status;
    }

    @Override
    public void serviceReload() throws Exception {
        if (commandServer != null && !configContent.isEmpty()) {
            commandServer.startOrReloadService(configContent, null);
        }
    }

    @Override
    public void serviceStop() throws Exception {
        EngineState.markDisconnected("engine stopped");
        stopForeground(true);
        stopSelf();
    }

    @Override
    public void setSystemProxyEnabled(boolean enabled) throws Exception {
        // no system proxy management
    }

    @Override
    public void writeDebugMessage(String message) {
        Log.d(TAG, message);
        EnginePlugin.appendEngineLog(message);
    }

    private NetworkInterface findDefaultInterface() throws Exception {
        NetworkInterface best = null;
        Enumeration<NetworkInterface> nis = NetworkInterface.getNetworkInterfaces();
        for (NetworkInterface ni : Collections.list(nis)) {
            if (!ni.isUp() || ni.isLoopback()) continue;
            if (best == null || ni.getIndex() < best.getIndex()) {
                Enumeration<java.net.InetAddress> ia = ni.getInetAddresses();
                if (ia.hasMoreElements()) {
                    best = ni;
                }
            }
        }
        return best;
    }

    private boolean isExpensiveNetwork(NetworkInterface ni) {
        String name = ni.getName() == null ? "" : ni.getName().toLowerCase();
        return name.startsWith("rmnet") || name.startsWith("ccmni")
                || name.startsWith("usb") || name.contains("tun");
    }

    private static String readFile(File file) throws IOException {
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] buf = new byte[(int) file.length()];
            int read = in.read(buf);
            return new String(buf, 0, Math.max(read, 0), java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID,
                    getString(R.string.vpn_channel_name), NotificationManager.IMPORTANCE_LOW);
            channel.setDescription(getString(R.string.vpn_channel_desc));
            nm.createNotificationChannel(channel);
        }
    }

    private Notification buildNotification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pending = PendingIntent.getActivity(this, 0, open,
                Build.VERSION.SDK_INT >= 31
                        ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                        : PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return b.setContentTitle(getString(R.string.app_name))
                .setContentText(text)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setContentIntent(pending)
                .setOngoing(true)
                .build();
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        try {
            nm.notify(NOTIFICATION_ID, buildNotification(notificationText));
        } catch (Exception ignore) {
            // notification permission denied
        }
    }

    static final class StringListIterator implements StringIterator {
        private final List<String> items;
        private int index = 0;

        StringListIterator(List<String> items) {
            this.items = items;
        }

        @Override
        public boolean hasNext() {
            return index < items.size();
        }

        @Override
        public int len() {
            return items.size();
        }

        @Override
        public String next() {
            return items.get(index++);
        }
    }

    static final class NetworkInterfaceListIterator implements NetworkInterfaceIterator {
        private final List<io.nekohasekai.libbox.NetworkInterface> items;
        private int index = 0;

        NetworkInterfaceListIterator(List<io.nekohasekai.libbox.NetworkInterface> items) {
            this.items = items;
        }

        @Override
        public boolean hasNext() {
            return index < items.size();
        }

        @Override
        public io.nekohasekai.libbox.NetworkInterface next() {
            return items.get(index++);
        }
    }
}
