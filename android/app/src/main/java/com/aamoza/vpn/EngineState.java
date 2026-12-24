package com.aamoza.vpn;

/**
 * Thread-safe snapshot of the VPN engine state, shared between
 * {@link BoxVpnService} (writer) and {@link EnginePlugin} (reader).
 */
public final class EngineState {

    private static volatile String state = "disconnected";
    private static volatile String profileLabel = "";
    private static volatile String lastError = "";
    private static volatile long connectedSinceMs = 0L;
    private static volatile long uplink = 0L;
    private static volatile long downlink = 0L;
    private static volatile long uplinkTotal = 0L;
    private static volatile long downlinkTotal = 0L;
    private static volatile int connectionsIn = 0;
    private static volatile int connectionsOut = 0;
    private static volatile long startedAtMs = 0L;

    private EngineState() {
    }

    static synchronized void begin(String label) {
        profileLabel = label;
        state = "connecting";
        lastError = "";
        connectedSinceMs = 0L;
        startedAtMs = System.currentTimeMillis();
        uplink = 0L;
        downlink = 0L;
        uplinkTotal = 0L;
        downlinkTotal = 0L;
        connectionsIn = 0;
        connectionsOut = 0;
    }

    static synchronized void setState(String s) {
        state = s;
    }

    static synchronized void markConnected() {
        if (!"connected".equals(state)) {
            state = "connected";
            connectedSinceMs = System.currentTimeMillis();
        }
    }

    static synchronized void markDisconnected(String message) {
        state = "disconnected";
        connectedSinceMs = 0L;
        if (message != null && !message.isEmpty()) {
            lastError = message;
        }
    }

    static synchronized void markError(String message) {
        state = "error";
        lastError = message;
    }

    static synchronized void markStopped() {
        state = "disconnected";
        connectedSinceMs = 0L;
        uplink = 0L;
        downlink = 0L;
    }

    static synchronized void updateTraffic(long up, long down, long upTotal, long downTotal, int in, int out) {
        uplink = Math.max(0L, up);
        downlink = Math.max(0L, down);
        uplinkTotal = Math.max(0L, upTotal);
        downlinkTotal = Math.max(0L, downTotal);
        connectionsIn = in;
        connectionsOut = out;
    }

    /** [state, profileLabel, lastError, connectedSinceMs, uplink, downlink, uplinkTotal, downlinkTotal, connectionsIn, connectionsOut, startedAtMs]. */
    public static synchronized Object[] snapshot() {
        return new Object[]{
                state,
                profileLabel,
                lastError,
                connectedSinceMs,
                uplink,
                downlink,
                uplinkTotal,
                downlinkTotal,
                connectionsIn,
                connectionsOut,
                startedAtMs,
        };
    }
}
