import 'package:flutter/material.dart';
import 'core.dart';
import 'main.dart';

class Scope extends InheritedWidget {
  const Scope({super.key, required this.s, required super.child});
  final AppState s;
  static AppState of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<Scope>()!.s;
  @override bool updateShouldNotify(Scope old) => true;
}

Color on(Color c) => c.computeLuminance() > .4 ? const Color(0xff10142b) : Colors.white;

/// Same paper, ink and highlighter as the web panel, in the college's own colours.
ThemeData look(Map t, Brightness b) {
  final brand = Color(College.hex(t['brand'])), hi = Color(College.hex(t['highlight'])), dark = b == Brightness.dark, r = (t['radius'] as num).toDouble();
  final ink = dark ? const Color(0xfff2f4ff) : const Color(0xff10142b), paper = dark ? const Color(0xff1a2040) : Colors.white, desk = dark ? const Color(0xff10142b) : const Color(0xffeef1fa), line = dark ? const Color(0xff343d6b) : const Color(0xffd5dbee), soft = dark ? Color.lerp(brand, Colors.white, .55)! : brand;
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(r));
  final s = ColorScheme.fromSeed(seedColor: brand, brightness: b).copyWith(primary: brand, onPrimary: on(brand), surface: paper, onSurface: ink, onSurfaceVariant: dark ? const Color(0xff9ea7cd) : const Color(0xff5a6285), outline: line, outlineVariant: line, secondaryContainer: hi, onSecondaryContainer: on(hi), surfaceContainerHighest: dark ? const Color(0xff212850) : const Color(0xfff5f7fd));
  return ThemeData(colorScheme: s, scaffoldBackgroundColor: desk, dividerColor: line, visualDensity: t['density'] == 'compact' ? VisualDensity.compact : VisualDensity.standard,
    appBarTheme: AppBarTheme(backgroundColor: brand, foregroundColor: on(brand), centerTitle: false, elevation: 0, scrolledUnderElevation: 0),
    navigationBarTheme: NavigationBarThemeData(backgroundColor: paper, indicatorColor: hi, height: 66, iconTheme: WidgetStateProperty.resolveWith((x) => IconThemeData(color: x.contains(WidgetState.selected) ? on(hi) : ink)), labelTextStyle: WidgetStateProperty.resolveWith((x) => TextStyle(fontSize: 12, color: ink, fontWeight: x.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500))),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(shape: shape, minimumSize: const Size(48, 48), textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(shape: shape, minimumSize: const Size(48, 48), foregroundColor: ink, side: BorderSide(color: line), textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(shape: shape, minimumSize: const Size(48, 48), foregroundColor: soft, textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: soft, linearTrackColor: line),
    inputDecorationTheme: InputDecorationTheme(filled: true, fillColor: paper, border: OutlineInputBorder(borderRadius: BorderRadius.circular(r), borderSide: BorderSide(color: line)), enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(r), borderSide: BorderSide(color: line))),
    dialogTheme: DialogThemeData(backgroundColor: paper, shape: shape), bottomSheetTheme: BottomSheetThemeData(backgroundColor: paper, showDragHandle: true));
}

class Panel extends StatelessWidget {
  const Panel({super.key, this.title, required this.children, this.stripe, this.trailing});
  final String? title; final List<Widget> children; final int? stripe; final Widget? trailing;
  @override Widget build(BuildContext context) {
    final t = Theme.of(context), r = (Scope.of(context).c?.settings['theme']['radius'] as num? ?? 8).toDouble();
    return Container(margin: const EdgeInsets.only(bottom: 12), clipBehavior: Clip.antiAlias, decoration: BoxDecoration(color: t.colorScheme.surface, borderRadius: BorderRadius.circular(r), border: Border.all(color: t.dividerColor)),
      child: Container(padding: const EdgeInsets.all(14), decoration: stripe == null ? null : BoxDecoration(border: Border(left: BorderSide(color: Color(stripe!), width: 6))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [if (title != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(children: [Expanded(child: Text(title!, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))), ?trailing])), ...children])));
  }
}
class Mark extends StatelessWidget {
  const Mark(this.text, this.tone, {super.key});
  final String text, tone;
  @override Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark, hi = Theme.of(context).colorScheme.secondaryContainer;
    final (bg, fg) = switch (tone) { 'ok' => dark ? (0xff14402f, 0xff7fe0b9) : (0xffdff3ea, 0xff0b6b4f), 'warn' => dark ? (0xff4a330a, 0xffffd08a) : (0xffffeccb, 0xff7a4b00), 'bad' => dark ? (0xff521521, 0xffff9dab) : (0xfffde3e6, 0xffad0f28), 'hi' => (hi.toARGB32(), on(hi).toARGB32()), 'info' => dark ? (0xff28367a, 0xffb4c3ff) : (0xffe2e8fd, 0xff20389c), _ => dark ? (0xff212850, 0xff9ea7cd) : (0xffeef1fa, 0xff5a6285) };
    return Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), decoration: BoxDecoration(color: Color(bg), borderRadius: BorderRadius.circular(5)), child: Text(text, style: TextStyle(color: Color(fg), fontSize: 13, fontWeight: FontWeight.w600)));
  }
}
class Nothing extends StatelessWidget {
  const Nothing(this.icon, this.title, [this.text]);
  final IconData icon; final String title; final String? text;
  @override Widget build(BuildContext context) { final m = Theme.of(context).colorScheme.onSurfaceVariant; return Padding(padding: const EdgeInsets.symmetric(vertical: 26), child: Column(children: [Icon(icon, size: 30, color: m), const SizedBox(height: 8), Text(title, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)), if (text != null) Text(text!, textAlign: TextAlign.center, style: TextStyle(color: m))])); }
}
class Muted extends StatelessWidget { const Muted(this.t, {super.key});
  final String t; @override Widget build(BuildContext context) => Text(t, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant, fontSize: 14)); }

Future<String?> askText(BuildContext context, {required String title, String? text, required String label, required String yes, bool required = true, bool number = false, bool danger = false}) {
  final t = TextEditingController();
  return showDialog<String>(context: context, builder: (c) => StatefulBuilder(builder: (c, set) => AlertDialog(title: Text(title), content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [if (text != null) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(text)), TextField(controller: t, autofocus: true, minLines: 1, maxLines: number ? 1 : 3, keyboardType: number ? TextInputType.number : TextInputType.text, style: number ? const TextStyle(fontSize: 26, letterSpacing: 6, fontWeight: FontWeight.w700) : null, decoration: InputDecoration(labelText: label), onChanged: (_) => set(() {}))])),
    actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')), FilledButton(style: danger ? FilledButton.styleFrom(backgroundColor: const Color(0xffad0f28), foregroundColor: Colors.white) : null, onPressed: required && t.text.trim() == '' ? null : () => Navigator.pop(c, t.text.trim()), child: Text(yes))])));
}
Future<bool> askYes(BuildContext context, String title, String text, String yes, {bool danger = false}) async => await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: Text(title), content: Text(text), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(style: danger ? FilledButton.styleFrom(backgroundColor: const Color(0xffad0f28), foregroundColor: Colors.white) : null, onPressed: () => Navigator.pop(c, true), child: Text(yes))])) ?? false;
