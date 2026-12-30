import 'dart:convert';
import 'dart:io';
import 'package:exam_duty/core.dart';
import 'package:flutter_test/flutter_test.dart';

J read(String f) => jsonDecode(File('assets/$f').readAsStringSync()) as J;
void main() {
  final def = read('defaults.json'), raw = read('demo.json');
  final at = DateTime.utc(2026, 12, 30, 2, 30); // 8:00 in India
  College college(void Function(J d)? change, {String role = 'faculty'}) {
    final d = jsonDecode(jsonEncode(raw['data'])) as J; d['profiles'] = [<String, dynamic>{...raw['me'] as Map, 'role': role}]; change?.call(d);
    return College(d, def, meId: 'demo-faculty', at: at);
  }
  test('times, dates and the demo clock', () {
    expect(niceTime('13:05:00'), '1:05 pm'); expect(niceTime('00:00'), '12:00 am'); expect(niceDate('2026-12-30'), 'Wed 30 Dec');
    expect(college(null).now.hour, 8); expect(college(null).today, '2026-12-30');
    expect(shiftDates({'a': '2026-12-31', 'b': ['2026-12-31T10:00:00Z'], 'c': '12:30'}, 1), {'a': '2027-01-01', 'b': ['2027-01-01T10:00:00Z'], 'c': '12:30'});
  });
  test('my duties come in order, and an unpublished exam stays hidden', () {
    final c = college(null); expect(c.mine, isNotEmpty);
    final t = [for (final x in c.mine) '${c.sessionOf(x)['date']}${c.sessionOf(x)['start_time']}']; expect(t, [...t]..sort());
    expect(college((d) { for (final e in d['exams'] as List) { e['status'] = 'draft'; } }).mine, isEmpty);
  });
  test('the most specific rule wins and a removed rule is off', () {
    J r(J scope, String s, int h, {bool on = true}) => {'key': 'swaps', 'strength': s, 'value': {'hours': h}, 'scope': scope, 'enabled': on, 'custom': null};
    final c = college((d) => d['rules'] = [r({'duty_key': 'supervisor'}, 'block', 5), r({}, 'block', 24)]), x = c.mine.first;
    expect(c.rule('swaps', x)['value']['hours'], 5); expect(c.rule('swaps', {...x, 'duty_key': 'squad'})['value']['hours'], 24);
    final off = college((d) => d['rules'] = [r({}, 'block', 24, on: false)]); expect(off.rule('swaps', off.mine.first)['strength'], 'off'); expect(off.next.every((y) => !off.canSwap(y)), isTrue);
  });
  test('check-in opens 90 minutes before reporting', () {
    final c = college(null), x = c.next.first, s = c.sessionOf(x), start = day(s['date']).add(Duration(minutes: c.report(x)));
    College when(int before) { final d = jsonDecode(jsonEncode(raw['data'])) as J; d['profiles'] = [raw['me']]; return College(d, def, at: start.subtract(Duration(minutes: before, hours: 5) + const Duration(minutes: 30))); }
    expect(when(91).canCheckIn(x), isFalse); expect(when(89).canCheckIn(x), isTrue);
  });
  test('roles decide what is shown', () {
    expect(college(null).toDecide, isEmpty); expect(college(null).can('examday'), isFalse);
    expect(college(null, role: 'controller').can('anything'), isTrue); expect(college(null, role: 'controller').toDecide, isNotEmpty);
  });
  test('changed words, colours and cards from the admin panel are used', () {
    final c = college((d) => d['settings'] = {'labels': {'block': 'Hall'}, 'theme': {'brand': '#112233'}, 'app_home': [{'key': 'share', 'on': false}]});
    expect(c.word('block'), 'Hall'); expect(c.settings['theme']['brand'], '#112233'); expect(c.settings['theme']['highlight'], isNotNull);
    expect((c.settings['app_home'] as List).first, {'key': 'share', 'on': false}); expect((c.settings['app_home'] as List).length, greaterThan(3));
  });
}
