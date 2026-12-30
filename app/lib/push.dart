import 'dart:async';
import 'package:firebase_app_installations/firebase_app_installations.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';

/// Notifications. The Firebase values come from the college's own settings, so the same app works for any Firebase project.
class Push {
  static final _local = FlutterLocalNotificationsPlugin();
  static final status = ValueNotifier<String>('');
  static StreamSubscription? _a, _b, _c;
  static String? _for;
  static bool get possible => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  static Future<void> start(Map fb, String profile, {required void Function(String kind) open, required VoidCallback fresh}) async {
    if (!possible) { status.value = 'Notifications work in the Android app.'; return; }
    if ((fb['app_id'] ?? '') == '') { status.value = 'The exam cell has not set up phone notifications yet.'; return; }
    if (_for == '$profile${fb['app_id']}') return;
    try {
      final p = await SharedPreferences.getInstance(), was = p.getString('fb_app_id');
      // Android reads these before Flutter starts, so notifications also arrive when the app is closed.
      for (final k in ['project_id', 'app_id', 'api_key', 'sender_id']) { await p.setString('fb_$k', '${fb[k]}'); }
      try {
        await Firebase.initializeApp(options: FirebaseOptions(apiKey: fb['api_key'], appId: fb['app_id'], messagingSenderId: '${fb['sender_id']}', projectId: fb['project_id']));
      } on FirebaseException catch (_) {
        if (was != null && was != fb['app_id']) { status.value = 'Close the app fully and open it again to finish setting up notifications.'; return; }
        Firebase.app();
      }
      await _local.initialize(settings: const InitializationSettings(android: AndroidInitializationSettings('ic_stat')), onDidReceiveNotificationResponse: (r) => open(r.payload ?? ''));
      final m = FirebaseMessaging.instance, ok = await m.requestPermission();
      if (ok.authorizationStatus == AuthorizationStatus.denied) { status.value = 'Notifications are off. Allow them for this app in the phone settings.'; return; }
      await p.remove('push_off');
      await m.setAutoInitEnabled(true);
      await m.register();
      await _keep(await FirebaseInstallations.instance.getId());
      _a ??= m.onRegistered.listen(_keep);
      _b ??= FirebaseMessaging.onMessage.listen((e) {
        final n = e.notification, k = '${e.data['kind'] ?? ''}'; fresh();
        if (n == null) return;
        final urgent = const ['offer', 'declined', 'noshow', 'late', 'today', 'drawn'].contains(k);
        _local.show(id: e.hashCode & 0x7fffffff, title: n.title, body: n.body, payload: k, notificationDetails: NotificationDetails(android: AndroidNotificationDetails(urgent ? 'urgent' : 'duties', urgent ? 'Urgent' : 'Duties', importance: urgent ? Importance.max : Importance.high, priority: Priority.high, styleInformation: BigTextStyleInformation(n.body ?? ''))));
      });
      _c ??= FirebaseMessaging.onMessageOpenedApp.listen((e) => open('${e.data['kind'] ?? ''}'));
      final first = await m.getInitialMessage();
      if (first != null) open('${first.data['kind'] ?? ''}');
      _for = '$profile${fb['app_id']}'; status.value = 'Notifications are on.';
    } catch (e) { debugPrint('push: $e'); status.value = 'Notifications could not be switched on. $e'; }
  }
  /// Tell the server that this phone belongs to whoever is signed in now.
  static Future<void> _keep(String id) async { if (sb.auth.currentUser != null) await LiveApi().act('device.add', {'token': id}); }

  /// On sign-out this phone stops receiving anything.
  static Future<void> stop() async {
    if (_for == null) return;
    _for = null; status.value = '';
    await (await SharedPreferences.getInstance()).setBool('push_off', true);
    try { await LiveApi().act('device.remove', {'token': await FirebaseInstallations.instance.getId()}); } catch (e) { debugPrint('push: $e'); }
    await finish();
  }
  /// Signing out without a connection leaves this to be done the next time the app opens.
  static Future<void> finish() async {
    final p = await SharedPreferences.getInstance();
    if (!possible || p.getBool('push_off') != true) return;
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp();
      await FirebaseMessaging.instance.setAutoInitEnabled(false); await FirebaseMessaging.instance.unregister();
      await p.remove('push_off');
    } catch (e) { debugPrint('push: $e'); }
  }
}
