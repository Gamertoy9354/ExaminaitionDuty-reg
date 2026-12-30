import 'dart:convert';
import 'dart:io';
import 'package:exam_duty/api.dart';
import 'package:exam_duty/core.dart';
import 'package:exam_duty/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Future<AppState> open(WidgetTester t, String as, {double scale = 1}) async {
  t.view.physicalSize = const Size(360 * 3, 760 * 3); t.view.devicePixelRatio = 3; t.platformDispatcher.textScaleFactorTestValue = scale; addTearDown(t.view.reset); addTearDown(t.platformDispatcher.clearAllTestValues);
  DemoApi.reset(); final s = AppState(jsonDecode(File('assets/defaults.json').readAsStringSync()) as J);
  await t.pumpWidget(App(s)); await t.runAsync(() => s.enter(DemoApi(as == 'controller'))); await t.pump(); await t.pump(const Duration(seconds: 1));
  return s;
}
Future<void> settle(WidgetTester t) async { for (var i = 0; i < 6; i++) { await t.pump(const Duration(milliseconds: 200)); } }
void main() {
  testWidgets('faculty: every tab opens at normal and large text', (t) async {
    for (final scale in [1.0, 1.6]) {
      final s = await open(t, 'faculty', scale: scale);
      expect(find.textContaining('Hello,'), findsOneWidget);
      for (final k in ['duties', 'leave', 'home']) { s.go(k); await settle(t); expect(t.takeException(), isNull, reason: '$k at $scale'); }
      s.dispose();
    }
  });
  testWidgets('faculty: confirming a duty and telling the exam cell you cannot come', (t) async {
    final s = await open(t, 'faculty'); s.go('duties'); await settle(t);
    final x = s.c!.next.firstWhere((x) => x['status'] == 'assigned');
    s.act('duty.confirm', {'duty_id': x['id']}); await settle(t); expect(s.c!.duty[x['id']]!['status'], 'confirmed');
    await t.ensureVisible(find.text('I cannot come').first); await t.pump(); await t.tap(find.text('I cannot come').first); await settle(t); expect(find.text('You cannot come?'), findsOneWidget);
    await t.enterText(find.byType(TextField), 'Medical'); await t.pump(); await t.tap(find.text('Tell the exam cell')); await settle(t); expect(s.c!.mine.any((q) => q['status'] == 'declined'), isTrue);
    await t.pump(const Duration(seconds: 8)); s.dispose();
  });
  testWidgets('exam cell: exam day and requests', (t) async {
    final s = await open(t, 'controller');
    for (final k in ['live', 'requests', 'me']) { s.go(k); await settle(t); expect(t.takeException(), isNull, reason: k); }
    s.go('requests'); await settle(t); expect(find.text('Approve'), findsWidgets); final n = s.c!.toDecide.length;
    await t.tap(find.text('Approve').first); await settle(t); expect(s.c!.toDecide.length, n - 1);
    await t.pump(const Duration(seconds: 5)); s.dispose();
  });
}
