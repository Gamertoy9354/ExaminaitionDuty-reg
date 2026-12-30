package com.examduty.app

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions

/**
 * The Firebase values come from the college's settings, not from a file inside the app.
 * They are read here so that a notification can wake the app when it is fully closed.
 */
class ExamApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel("urgent", "Urgent", NotificationManager.IMPORTANCE_HIGH).apply { description = "Replacements, changes and exam-day alerts" })
            manager.createNotificationChannel(NotificationChannel("duties", "Duties", NotificationManager.IMPORTANCE_DEFAULT).apply { description = "New duties, reminders and messages" })
        }
        val saved = getSharedPreferences("FlutterSharedPreferences", Context.MODE_PRIVATE)
        fun value(key: String) = saved.getString("flutter.fb_$key", null)?.takeIf { it.isNotBlank() && it != "null" }
        val app = value("app_id") ?: return
        val key = value("api_key") ?: return
        val project = value("project_id") ?: return
        if (FirebaseApp.getApps(this).isEmpty()) try {
            FirebaseApp.initializeApp(this, FirebaseOptions.Builder().setApplicationId(app).setApiKey(key).setProjectId(project).setGcmSenderId(value("sender_id")).build())
        } catch (_: RuntimeException) { /* Wrong values must never stop the app from opening. */ }
    }
}
