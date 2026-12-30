/// Pure logic, no Flutter: reads the snapshot the server sends and answers simple questions about it.
/// Decisions (may this person swap, is this code right) are always made on the server.
library;

typedef J = Map<String, dynamic>;
List<J> _l(dynamic x) => ((x as List?) ?? const []).cast<J>();

int mins(String t) => int.parse(t.substring(0, 2)) * 60 + int.parse(t.substring(3, 5));
String niceTime(String t) => niceMin(mins(t));
String niceMin(int m) { final h = (m ~/ 60) % 24, x = m % 60; return '${h % 12 == 0 ? 12 : h % 12}:${x.toString().padLeft(2, '0')} ${h < 12 ? 'am' : 'pm'}'; }
const _mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
DateTime day(String d) => DateTime.utc(int.parse(d.substring(0, 4)), int.parse(d.substring(5, 7)), int.parse(d.substring(8, 10)));
String iso(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
String niceDate(String d) { final x = day(d); return '${days[x.weekday - 1].substring(0, 3)} ${x.day} ${_mon[x.month - 1]}'; }
String cut(dynamic t) => t == null ? '' : t.toString().substring(0, 5);
String ago(String? at, DateTime now) {
  if (at == null) return '';
  final m = now.difference(DateTime.parse(at)).inMinutes;
  return m < 1 ? 'just now' : m < 60 ? '$m min ago' : m < 1440 ? '${m ~/ 60} h ago' : niceDate(iso(DateTime.parse(at).toUtc()));
}

/// Move every date in the demo so that its first day is today.
dynamic shiftDates(dynamic x, int by) {
  if (x is Map) return x.map<String, dynamic>((k, v) => MapEntry(k as String, shiftDates(v, by)));
  if (x is List) return x.map((v) => shiftDates(v, by)).toList();
  if (x is String && RegExp(r'^\d{4}-\d\d-\d\d(T.*)?$').hasMatch(x)) return iso(day(x).add(Duration(days: by))) + x.substring(10);
  return x;
}

class College {
  College(this.d, J defaults, {this.meId, this.at}) : _def = defaults {
    final saved = (d['settings'] as Map?) ?? {}, base = defaults['settings'] as J;
    settings = {
      for (final k in base.keys)
        k: saved[k] == null ? base[k] : base[k] is List ? saved[k] : k == 'roles' ? {'controller': base[k]['controller'], ...(saved[k] as Map)} : {...(base[k] as Map), ...(saved[k] as Map)},
    };
    // Cards added in a later version still show up.
    final have = {for (final c in settings['app_home'] as List) c['key']};
    settings['app_home'] = [...settings['app_home'] as List, ...(base['app_home'] as List).where((c) => !have.contains(c['key']))];
    me = _l(d['profiles']).where((p) => meId == null || p['id'] == meId).firstOrNull ?? {'role': 'faculty', 'name': '', 'person_id': null};
    for (final p in [..._l(d['people']), ..._l(d['directory'])]) { person.putIfAbsent(p['id'], () => p); }
    for (final (t, m) in [('exams', exam), ('sessions', session), ('blocks', block), ('departments', dept), ('duties', duty)]) { for (final x in _l(d[t])) { m[x['id']] = x; } }
  }
  final J d; final J _def; final String? meId; final DateTime? at;
  late final Map<String, dynamic> settings; late final J me;
  final Map<String, J> person = {}, exam = {}, session = {}, block = {}, dept = {}, duty = {};

  DateTime get utc => at ?? DateTime.now().toUtc();
  /// The clock on the college wall. India has one time zone and no summer time.
  DateTime get now { final u = utc; if (settings['general']['timezone'] == 'Asia/Kolkata') return u.add(const Duration(hours: 5, minutes: 30)); final l = u.toLocal(); return DateTime.utc(l.year, l.month, l.day, l.hour, l.minute); }
  String get today => iso(now);
  int until(String date, int minute) => day(date).add(Duration(minutes: minute)).difference(now).inMinutes;

  String get role => me['role'];
  String? get personId => me['person_id'];
  String word(String k) => settings['labels'][k] ?? k;
  bool can(String perm) { if (role == 'controller') return true; final c = ((settings['roles'][role]?['can'] as List?) ?? const []); return c.contains('*') || perm.split('|').any(c.contains); }
  String roleName(String k) => settings['roles'][k]?['name'] ?? k;
  String nameOf(String? id) => person[id]?['name'] ?? 'Someone';
  String deptOf(String? id) => dept[person[id]?['department_id']]?['name'] ?? '';

  /// The most specific version of a rule wins, as on the server.
  J rule(String key, J? x) {
    final def = _def['rules'][key] as J, s = x == null ? null : session[x['session_id']], e = x == null ? null : exam[x['exam_id']], p = person[x?['person_id'] ?? personId];
    J? best; var score = -1, known = false;
    for (final r in _l(d['rules'])) {
      if (r['key'] != key || r['custom'] != null) continue;
      known = true;
      if (r['enabled'] == false) continue;
      final c = (r['scope'] as Map?) ?? {}; String? date = s?['date'];
      if (c['person_id'] != null && c['person_id'] != p?['id'] || c['designation_id'] != null && c['designation_id'] != p?['designation_id'] || c['department_id'] != null && c['department_id'] != p?['department_id']) continue;
      if (c['duty_key'] != null && c['duty_key'] != x?['duty_key'] || c['exam_kind'] != null && c['exam_kind'] != e?['kind']) continue;
      if (date != null && (r['from_date'] != null && date.compareTo(r['from_date']) < 0 || r['to_date'] != null && date.compareTo(r['to_date']) > 0)) continue;
      final v = (c['person_id'] != null ? 32 : 0) + (c['designation_id'] != null ? 16 : 0) + (c['department_id'] != null ? 8 : 0) + (c['duty_key'] != null ? 4 : 0) + (c['exam_kind'] != null ? 2 : 0) + (r['from_date'] != null || r['to_date'] != null ? 1 : 0);
      if (v >= score) { best = r; score = v; }
    }
    if (best != null) return {'strength': best['strength'], 'value': {...def['value'] as Map, ...(best['value'] as Map? ?? {})}};
    return {'strength': known ? 'off' : def['strength'], 'value': def['value']};
  }

  J? kind(String key) => _l(settings['duties']).where((k) => k['key'] == key).firstOrNull;
  String dutyName(J x) => kind(x['duty_key'])?['name'] ?? x['duty_key'];
  int color(J x) => hex(kind(x['duty_key'])?['color'] ?? settings['theme']['brand']);
  static int hex(String c) => 0xff000000 | int.parse(c.replaceFirst('#', ''), radix: 16);
  J sessionOf(J x) => session[x['session_id']]!;
  int report(J x) => mins(sessionOf(x)['start_time']) - (((rule('report', x)['value']['minutes'] as Map?)?[x['duty_key']] ?? 30) as num).toInt();
  int endOf(J x) => mins(sessionOf(x)['end_time']) + ((block[x['block_id']]?['extra_minutes'] ?? 0) as num).toInt();
  String place(J x) {
    if (x['block_id'] != null) return '${word('block')} ${block[x['block_id']]?['label'] ?? ''}'.trim();
    return kind(x['duty_key'])?['place'] == 'block' && exam[x['exam_id']]?['room_mode'] == 'draw' ? '${word('block')} drawn on exam day' : 'Control room';
  }
  double points(J x) {
    final v = rule('points', x)['value'], s = sessionOf(x), base = ((v['duty']?[x['duty_key']] ?? 1) as num).toDouble();
    final over = ((endOf(x) - mins(s['start_time'])) / 60 - 3).clamp(0, 24) * ((v['extra_hour'] ?? 0) as num);
    return (base + (base > 0 ? over : 0)) * (day(s['date']).weekday >= 6 ? ((v['weekend'] ?? 1) as num) : 1);
  }
  String sessionName(J s) => '${niceDate(s['date'])}, ${(s['label'] ?? '') == '' ? niceTime(s['start_time']) : s['label']}';
  String when(J s) => '${niceDate(s['date'])}, ${niceTime(s['start_time'])}';

  /// (what to call it, tone)
  (String, String) state(J x) => switch (x['attendance'] ?? x['status']) { 'present' => ('Present', 'ok'), 'late' => ('Late', 'warn'), 'absent' => ('Absent', 'bad'), 'confirmed' => ('Confirmed', 'ok'), 'declined' => ('Cannot come', 'bad'), 'assigned' => ('Not confirmed', 'info'), _ => ('Empty', 'mute') };

  int _byTime(J a, J b) { final s = sessionOf(a), t = sessionOf(b); return '${s['date']}${s['start_time']}'.compareTo('${t['date']}${t['start_time']}'); }
  bool _live(J x) => const ['published', 'closed'].contains(exam[x['exam_id']]?['status']) && session[x['session_id']] != null && sessionOf(x)['status'] != 'cancelled';
  late final List<J> mine = _l(d['duties']).where((x) => personId != null && x['person_id'] == personId && _live(x)).toList()..sort(_byTime);
  bool over(J x) => until(sessionOf(x)['date'], endOf(x)) <= 0;
  List<J> get next => mine.where((x) => !over(x)).toList();
  List<J> get past => mine.where(over).toList().reversed.toList();
  List<J> get offers => _l(d['offers']).where((o) => o['person_id'] == personId && personId != null && o['status'] == 'offered' && DateTime.parse(o['expires_at']).isAfter(utc)).toList();
  List<J> get asks => _l(d['swaps']).where((s) => s['to_person'] == personId && personId != null && s['status'] == 'requested').toList();
  List<J> get swaps => _l(d['swaps']).where((s) => personId != null && (s['from_person'] == personId || s['to_person'] == personId)).toList()..sort((a, b) => '${b['created_at']}'.compareTo('${a['created_at']}'));
  List<J> get leave => _l(d['absences']).where((a) => a['person_id'] == personId && personId != null).toList()..sort((a, b) => '${b['from_date']}'.compareTo('${a['from_date']}'));
  late final List<J> notices = _l(d['notices']).where((n) => n['person_id'] == personId && personId != null || n['profile_id'] != null && n['profile_id'] == me['id']).toList()..sort((a, b) => '${b['created_at']}'.compareTo('${a['created_at']}'));
  int get unread => notices.where((n) => n['read_at'] == null).length;
  J? noticeFor(String kind, String? dutyId) => notices.where((n) => n['kind'] == kind && n['data']?['duty_id'] == dutyId).firstOrNull;
  List<J> contacts(J x) => _l(d['contacts']).where((c) => c['session_id'] == x['session_id']).toList();

  /// Check-in opens 90 minutes before the reporting time.
  bool canCheckIn(J x) => x['attendance'] == null && x['status'] != 'declined' && !over(x) && method(x) != 'admin' && until(sessionOf(x)['date'], report(x)) <= 90;
  String method(J x) => rule('checkin', x)['value']['method'];
  bool canSwap(J x) => rule('swaps', x)['strength'] != 'off' && x['status'] != 'declined' && x['attendance'] == null && !over(x);

  /* For people who run the exam or decide requests */
  List<J> get openSessions => session.values.where((s) => s['status'] != 'cancelled' && exam[s['exam_id']]?['status'] == 'published').toList()..sort((a, b) => '${a['date']}${a['start_time']}'.compareTo('${b['date']}${b['start_time']}'));
  List<J> seats(String sid) => _l(d['duties']).where((x) => x['session_id'] == sid).toList()..sort((a, b) { final p = place(a), q = place(b); return p == q ? dutyName(a).compareTo(dutyName(b)) : (a['block_id'] == null ? 1 : 0) != (b['block_id'] == null ? 1 : 0) ? (a['block_id'] == null ? 1 : -1) : p.compareTo(q); });
  List<J> get toDecide => !can('leave.decide') ? [] : _l(d['absences']).where((a) {
    if (a['status'] != 'requested') return false;
    final path = (rule('leave_path', {'person_id': a['person_id']})['value']['roles'] as List?) ?? [], step = (a['step'] ?? 0) as int;
    return role == 'controller' || a['person_id'] != personId && step < path.length && path[step] == role;
  }).toList()..sort((a, b) => '${a['from_date']}'.compareTo('${b['from_date']}'));
  List<J> get swapsToDecide => !can('requests') ? [] : _l(d['swaps']).where((s) => s['status'] == 'accepted').toList();
  String leaveKind(String k) => _l(settings['leave_kinds']).where((x) => x['key'] == k).firstOrNull?['name'] ?? k;
}
