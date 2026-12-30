import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'core.dart';

// Both values are public by design. What anyone can see or change is decided inside the database.
const supabaseUrl = String.fromEnvironment('SUPABASE_URL', defaultValue: 'https://xojsjyzyrcgqgrysjnbg.supabase.co');
const supabaseKey = String.fromEnvironment('SUPABASE_KEY', defaultValue: 'sb_publishable_RbiPLEZVIKHspadg8_eFLg_aV2y-Ttz');
SupabaseClient get sb => Supabase.instance.client;

class Refused implements Exception { Refused(this.text); final String text; @override String toString() => text; }
class Offline extends Refused { Offline() : super('No connection. Check the internet and try again.'); }

abstract class Api {
  bool get demo;
  Future<(J, String)?> load();
  Future<dynamic> act(String action, [J payload = const {}]);
  Future<void> read(List<String> ids);
  VoidCallback watch(VoidCallback changed);
}

Never _fail(Object e) {
  if (e is Refused) throw e;
  if (e is AuthException && e.statusCode != null) throw Refused(e.message);
  if (e is PostgrestException) throw Refused(e.message);
  final t = e.toString();
  if (e is AuthRetryableFetchException || RegExp('SocketException|ClientException|Failed host|TimeoutException|Connection|HandshakeException').hasMatch(t)) throw Offline();
  throw Refused(t);
}

class LiveApi implements Api {
  @override bool get demo => false;
  @override Future<(J, String)?> load() async {
    final s = sb.auth.currentSession;
    if (s == null) return null;
    try {
      final raw = await sb.rpc('my_snapshot').timeout(const Duration(seconds: 25));
      return raw == null ? null : (Map<String, dynamic>.from(raw as Map), s.user.id);
    } catch (e) { _fail(e); }
  }
  @override Future<dynamic> act(String action, [J payload = const {}]) async {
    try {
      final r = await sb.functions.invoke('api', body: {'action': action, 'payload': payload}).timeout(const Duration(seconds: 40));
      return (r.data as Map?)?['result'];
    } on FunctionException catch (e) {
      final x = e.details; throw Refused(x is Map && x['error'] != null ? x['error'].toString() : 'The server did not answer properly. Try again.');
    } catch (e) { _fail(e); }
  }
  @override Future<void> read(List<String> ids) async { try { await sb.from('notices').update({'read_at': DateTime.now().toUtc().toIso8601String()}).inFilter('id', ids); } catch (e) { _fail(e); } }
  @override VoidCallback watch(VoidCallback changed) {
    final ch = sb.channel('app');
    for (final t in ['duties', 'notices', 'sessions', 'swaps', 'offers', 'absences', 'settings']) { ch.onPostgresChanges(event: PostgresChangeEvent.all, schema: 'public', table: t, callback: (_) => changed()); }
    ch.subscribe();
    return () => sb.removeChannel(ch);
  }
}

/// Invented people, kept only on this phone. Enough of the rules to try every button.
class DemoApi implements Api {
  DemoApi(this.asController);
  final bool asController;
  static J? _d; static late J _me;
  @override bool get demo => true;
  static void reset() => _d = null;
  static const boss = 'demo-controller';
  Future<J> _data() async {
    if (_d == null) {
      final raw = jsonDecode(await rootBundle.loadString('assets/demo.json')) as J, now = DateTime.now().toUtc().add(const Duration(hours: 5, minutes: 30));
      _d = shiftDates(raw['data'], day(iso(now)).difference(day(raw['base'])).inDays) as J; _me = raw['me'];
    }
    return _d!;
  }
  @override Future<(J, String)?> load() async {
    final d = await _data(), me = asController ? {'id': boss, 'role': 'controller', 'person_id': null, 'name': 'Exam cell', 'email': '', 'must_change': false} : _me;
    return (jsonDecode(jsonEncode({...d, 'profiles': [me]})) as J, me['id'] as String);
  }
  J _row(String t, String id) => (_d![t] as List).cast<J>().firstWhere((x) => x['id'] == id, orElse: () => throw Refused('This is no longer there.'));
  @override Future<dynamic> act(String a, [J p = const {}]) async {
    final d = await _data(), at = DateTime.now().toUtc().toIso8601String(), me = _me['person_id'];
    await Future<void>.delayed(const Duration(milliseconds: 250));
    void swap(J w) { final x = _row('duties', w['duty_id']), o = w['other_duty_id']; x['person_id'] = w['to_person']; x['status'] = 'assigned'; if (o != null) { final y = _row('duties', o); y['person_id'] = w['from_person']; y['status'] = 'assigned'; } }
    switch (a) {
      case 'duty.confirm': _row('duties', p['duty_id'])['status'] = 'confirmed';
      case 'duty.decline': _row('duties', p['duty_id'])..['status'] = 'declined'..['decline_reason'] = p['reason'];
      case 'duty.checkin':
        final x = _row('duties', p['duty_id']);
        if (!p.containsKey('state')) { x['attendance'] = 'present'; x['attended_at'] = at; return {'late': false}; }
        x['attendance'] = p['state']; x['attended_at'] = at;
      case 'swap.options':
        final x = _row('duties', p['duty_id']), all = (d['duties'] as List).cast<J>(), busy = {for (final y in all) if (y['session_id'] == x['session_id']) y['person_id']}, mine = {for (final y in all) if (y['person_id'] == me) y['session_id']}, c = College(d, jsonDecode(await rootBundle.loadString('assets/defaults.json')));
        return [for (final q in (d['people'] as List).cast<J>()) if (!busy.contains(q['id'])) {'person_id': q['id'], 'name': q['name'], 'department': c.deptOf(q['id']), 'give': true, 'trade': [for (final y in all) if (y['person_id'] == q['id'] && y['session_id'] != x['session_id'] && !mine.contains(y['session_id']) && c.session[y['session_id']] != null && !c.over(y)) {'duty_id': y['id'], 'date': niceDate(c.sessionOf(y)['date']), 'time': niceTime(c.sessionOf(y)['start_time'])}]}]..sort((x, y) => '${x['name']}'.compareTo('${y['name']}'));
      case 'swap.request': (d['swaps'] as List).insert(0, {'id': 'w$at', 'duty_id': p['duty_id'], 'from_person': me, 'to_person': p['to_person'], 'other_duty_id': p['other_duty_id'], 'reason': p['reason'], 'status': 'requested', 'created_at': at});
      case 'swap.answer': _row('swaps', p['swap_id'])['status'] = p['accept'] == true ? 'accepted' : 'rejected';
      case 'swap.decide': final w = _row('swaps', p['swap_id']); w['status'] = p['ok'] == true ? 'approved' : 'rejected'; w['decide_note'] = p['note']; if (p['ok'] == true) swap(w);
      case 'swap.cancel': _row('swaps', p['swap_id'])['status'] = 'cancelled';
      case 'leave.request': (d['absences'] as List).insert(0, {...p, 'id': 'l$at', 'person_id': me, 'step': 0, 'category': 'leave', 'status': p['kind'] == 'avoid' ? 'approved' : 'requested', 'created_at': at}); return {'status': p['kind'] == 'avoid' ? 'approved' : 'requested', 'clashes': []};
      case 'leave.decide': _row('absences', p['leave_id'])..['status'] = p['ok'] == true ? 'approved' : 'rejected'..['decide_note'] = p['note']; return {'clashes': []};
      case 'leave.cancel': _row('absences', p['leave_id'])['status'] = 'cancelled';
      case 'session.code': _row('sessions', p['session_id'])['checkin_code'] = '${1000 + DateTime.now().millisecond * 8 + 13}';
      case 'prefs.save': _row('people', me)['prefs'] = p;
      default: throw Refused('This is switched off in the demo.');
    }
    return true;
  }
  @override Future<void> read(List<String> ids) async { for (final n in (_d!['notices'] as List).cast<J>()) { if (ids.contains(n['id'])) n['read_at'] = DateTime.now().toUtc().toIso8601String(); } }
  @override VoidCallback watch(VoidCallback changed) => () {};
}

/// The last picture of the college, so duties can be read without a connection.
class Cache {
  static Future<void> save(J d, String id) async { final p = await SharedPreferences.getInstance(); await p.setString('snapshot', jsonEncode({'at': DateTime.now().toUtc().toIso8601String(), 'id': id, 'd': d})); }
  static Future<(J, String, String)?> open() async { final s = (await SharedPreferences.getInstance()).getString('snapshot'); if (s == null) return null; final j = jsonDecode(s) as J; return (j['d'] as J, j['id'] as String, j['at'] as String); }
  static Future<void> clear() async => (await SharedPreferences.getInstance()).remove('snapshot');
}
