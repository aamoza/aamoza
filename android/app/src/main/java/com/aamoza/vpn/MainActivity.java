package com.aamoza.vpn;

import android.content.Intent;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        registerPlugin(EnginePlugin.class);
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == EnginePlugin.REQ_VPN_CONSENT) {
            EnginePlugin.onVpnConsentResult(resultCode);
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }
}
