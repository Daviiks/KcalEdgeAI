package dev.hybridai.kcaledge

import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.initialize

class KcalEdgeApp : Application() {

    var appCheckInitialized: Boolean = false
        private set

    override fun onCreate() {
        super.onCreate()
        runCatching {
            Firebase.initialize(context = this)
            val factory = if (BuildConfig.DEBUG) {
                // Debug App Check tokens are accepted for #BuildHybridAI 2026 submissions
                DebugAppCheckProviderFactory.getInstance()
            } else {
                PlayIntegrityAppCheckProviderFactory.getInstance()
            }
            Firebase.appCheck.installAppCheckProviderFactory(factory)
            appCheckInitialized = true
        }
    }
}
