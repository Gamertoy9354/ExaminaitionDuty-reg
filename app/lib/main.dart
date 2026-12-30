import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'api.dart';
import 'core.dart';
import 'push.dart';
import 'screens.dart';
import 'ui.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Supabase.initialize(url: supabaseUrl, publishableKey: supabaseKey);
  final defaults = jsonDecode(await rootBundle.loadString('assets/defaults.json')) as J;
  final app = AppState(defaults);
  runApp(App(app));
  app.begin();
}

enum Stage { loading, out, none, change, ready }

class AppState extends ChangeNotifier with WidgetsBindingObserver {
  AppState(this.defaults) { WidgetsBinding.instance.addObserver(this); }
  final J defaults;
  Api? api; College? c; Stage stage = Stage.loading; String? offlineSince; String error = ''; bool busy = false; int tab = 0;
  final messenger = GlobalKey<ScaffoldMessengerState>();
  VoidCallback? _stop; Timer? _soon, _tick; int _n = 0;

  Future<void> begin() async {
    final p = await SharedPreferences.getInstance(), demo = p.getString('demo');
    if (demo != null) return enter(DemoApi(demo == 'controller'));
    if (sb.auth.currentSession == null) { stage = Stage.out; unawaited(Push.finish()); return notifyListeners(); }
    await enter(LiveApi());
  }
  Future<void> enter(Api a) async {
    _stop?.call(); api = a; tab = 0; stage = Stage.loading; notifyListeners();
    // Show what we had last time straight away, then bring it up to date.
    if (!a.demo) { final old = await Cache.open(); if (old != null && old.$2 == sb.auth.currentUser?.id) { c = College(old.$1, defaults, meId: old.$2); offlineSince = old.$3; stage = Stage.ready; notifyListeners(); } }
    await reload();
    if (stage == Stage.out || stage == Stage.none) return;
    _stop = a.watch(soon);
    _tick ??= Timer.periodic(const Duration(seconds: 30), (_) { if (stage == Stage.ready) notifyListeners(); });
  }
  void soon() { _soon?.cancel(); _soon = Timer(const Duration(milliseconds: 900), reload); }
  @override void didChangeAppLifecycleState(AppLifecycleState state) { if (state == AppLifecycleState.resumed && stage == Stage.ready) reload(); }

  Future<void> reload() async {
    final a = api, n = ++_n; if (a == null) return;
    try {
      final r = await a.load();
      if (n != _n || a != api) return;
      if (r == null) { stage = a.demo || sb.auth.currentSession == null ? Stage.out : Stage.none; return notifyListeners(); }
      c = College(r.$1, defaults, meId: r.$2); offlineSince = null; error = '';
      stage = c!.me['must_change'] == true ? Stage.change : Stage.ready;
      if (!a.demo) { unawaited(Cache.save(r.$1, r.$2)); if (stage == Stage.ready) unawaited(Push.start(c!.settings['firebase'] as Map? ?? {}, r.$2, open: opened, fresh: soon)); }
    } catch (e) {
      if (n != _n) return;
      if (c == null) { error = '$e'; } else if (e is! Offline) { say('$e', bad: true); }
    }
    notifyListeners();
  }
  /// A tapped notification opens the matching page.
  void opened(String kind) { go(switch (kind) { 'leave' => 'requests', 'swap_result' || 'swap' || 'offer' => 'home', 'leave_result' => 'leave', 'declined' || 'noshow' => 'live', 'message' => 'home', _ => 'duties' }); soon(); }
  void go(String key) { final i = tabs(c).indexWhere((t) => t.$1 == key); if (i >= 0) { tab = i; notifyListeners(); } }

  Future<dynamic> act(String action, J payload, {String? done}) async {
    busy = true; notifyListeners();
    try { final r = await api!.act(action, payload); await reload(); if (done != null) say(done); return r ?? true; } catch (e) { say('$e', bad: true); return null; } finally { busy = false; notifyListeners(); }
  }
  void say(String t, {bool bad = false}) => messenger.currentState?..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(t), backgroundColor: bad ? const Color(0xffad0f28) : null, behavior: SnackBarBehavior.floating, duration: Duration(seconds: bad ? 7 : 4)));
  Future<void> demo(String as) async { DemoApi.reset(); (await SharedPreferences.getInstance()).setString('demo', as); await enter(DemoApi(as == 'controller')); }
  Future<void> leave() async {
    final was = api; _stop?.call(); _stop = null; api = null; stage = Stage.loading; notifyListeners();
    (await SharedPreferences.getInstance()).remove('demo');
    if (was != null && !was.demo) { await Push.stop(); await Cache.clear(); try { await sb.auth.signOut(scope: SignOutScope.local); } catch (_) {} }
    c = null; stage = Stage.out; notifyListeners();
  }
}

class App extends StatelessWidget {
  const App(this.s, {super.key});
  final AppState s;
  @override Widget build(BuildContext context) => ListenableBuilder(listenable: s, builder: (context, _) {
    final t = (s.c?.settings ?? s.defaults['settings'])['theme'] as Map;
    return Scope(s: s, child: MaterialApp(title: (s.c?.settings ?? s.defaults['settings'])['general']['app_name'], debugShowCheckedModeBanner: false, scaffoldMessengerKey: s.messenger,
      theme: look(t, Brightness.light), darkTheme: look(t, Brightness.dark), themeMode: switch (t['mode']) { 'light' => ThemeMode.light, 'dark' => ThemeMode.dark, _ => ThemeMode.system },
      home: switch (s.stage) {
        Stage.loading => Splash(error: s.error, retry: s.reload), Stage.out => const SignIn(), Stage.change => const NewPassword(), Stage.ready => const Shell(),
        Stage.none => Scaffold(body: Center(child: Padding(padding: const EdgeInsets.all(28), child: Column(mainAxisSize: MainAxisSize.min, children: [const Text('This login has no access yet. Ask the exam cell to give it a role.', textAlign: TextAlign.center), const SizedBox(height: 16), OutlinedButton(onPressed: s.leave, child: const Text('Sign out'))])))),
      }));
  });
}
class Splash extends StatelessWidget {
  const Splash({super.key, required this.error, required this.retry});
  final String error; final VoidCallback retry;
  @override Widget build(BuildContext context) => Scaffold(body: Center(child: error == '' ? const CircularProgressIndicator() : Padding(padding: const EdgeInsets.all(28), child: Column(mainAxisSize: MainAxisSize.min, children: [Text(error, textAlign: TextAlign.center), const SizedBox(height: 16), FilledButton(onPressed: retry, child: const Text('Try again')), TextButton(onPressed: Scope.of(context).leave, child: const Text('Back to sign in'))]))));
}
