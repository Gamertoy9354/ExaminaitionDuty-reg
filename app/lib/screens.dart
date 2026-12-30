import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'core.dart';
import 'push.dart';
import 'ui.dart';

/* ---------- signing in ---------- */
class SignIn extends StatefulWidget { const SignIn({super.key}); @override State<SignIn> createState() => _SignIn(); }
class _SignIn extends State<SignIn> {
  final mail = TextEditingController(), pass = TextEditingController(); String err = ''; bool busy = false, show = false;
  Future<void> go() async {
    setState(() { busy = true; err = ''; });
    try { await sb.auth.signInWithPassword(email: mail.text.trim(), password: pass.text); if (mounted) await Scope.of(context).enter(LiveApi()); }
    on AuthRetryableFetchException { err = 'No connection. Check the internet and try again.'; }
    on AuthException catch (e) { err = e.message.contains('Invalid login') ? 'Email or password is not right.' : e.message; }
    catch (_) { err = 'No connection. Check the internet and try again.'; }
    if (mounted) setState(() => busy = false);
  }
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), t = Theme.of(context);
    return Scaffold(body: SafeArea(child: Center(child: SingleChildScrollView(padding: const EdgeInsets.all(24), child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 420), child: AutofillGroup(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Align(alignment: Alignment.centerLeft, child: ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.asset('assets/icon.png', width: 60))), const SizedBox(height: 18),
      Text('Exam Duty', style: t.textTheme.headlineMedium!.copyWith(fontWeight: FontWeight.w800)), const Muted('Sign in with the login from your exam cell.'), const SizedBox(height: 22),
      TextField(controller: mail, keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email], textInputAction: TextInputAction.next, decoration: const InputDecoration(labelText: 'Email')), const SizedBox(height: 12),
      TextField(controller: pass, obscureText: !show, autofillHints: const [AutofillHints.password], onSubmitted: (_) => go(), decoration: InputDecoration(labelText: 'Password', suffixIcon: IconButton(tooltip: show ? 'Hide password' : 'Show password', icon: Icon(show ? Icons.visibility_off_outlined : Icons.visibility_outlined), onPressed: () => setState(() => show = !show)))),
      if (err != '') Padding(padding: const EdgeInsets.only(top: 10), child: Text(err, style: TextStyle(color: t.colorScheme.error, fontWeight: FontWeight.w600))), const SizedBox(height: 16),
      FilledButton(onPressed: busy ? null : go, child: Text(busy ? 'Signing in' : 'Sign in')), const SizedBox(height: 8), const Muted('Forgot your password? The exam cell can give you a new one.'), const Padding(padding: EdgeInsets.symmetric(vertical: 20), child: Divider()),
      const Text('Just looking?', style: TextStyle(fontWeight: FontWeight.w700)), const Muted('Try it with invented people. Nothing is sent anywhere.'), const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 8, children: [OutlinedButton(onPressed: () => s.demo('faculty'), child: const Text('Demo as faculty')), OutlinedButton(onPressed: () => s.demo('controller'), child: const Text('Demo as exam cell'))]),
    ])))))));
  }
}
class NewPassword extends StatefulWidget { const NewPassword({super.key}); @override State<NewPassword> createState() => _NewPassword(); }
class _NewPassword extends State<NewPassword> {
  final a = TextEditingController(), b = TextEditingController(); String err = ''; bool busy = false;
  Future<void> go() async {
    if (a.text.length < 8) return setState(() => err = 'Use at least 8 characters.');
    if (a.text != b.text) return setState(() => err = 'The two passwords are different.');
    setState(() { busy = true; err = ''; }); final s = Scope.of(context);
    try { await sb.auth.updateUser(UserAttributes(password: a.text)); await LiveApi().act('account.changed'); await s.reload(); } on AuthException catch (e) { err = e.message; } catch (e) { err = '$e'; }
    if (mounted) setState(() => busy = false);
  }
  @override Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: const Text('Choose your password')), body: ListView(padding: const EdgeInsets.all(20), children: [const Text('This is your first time here. Choose a password only you know.'), const SizedBox(height: 16), TextField(controller: a, obscureText: true, autofillHints: const [AutofillHints.newPassword], decoration: const InputDecoration(labelText: 'New password')), const SizedBox(height: 12), TextField(controller: b, obscureText: true, decoration: const InputDecoration(labelText: 'Type it again')), if (err != '') Padding(padding: const EdgeInsets.only(top: 10), child: Text(err, style: TextStyle(color: Theme.of(context).colorScheme.error))), const SizedBox(height: 16), FilledButton(onPressed: busy ? null : go, child: const Text('Save password')), TextButton(onPressed: Scope.of(context).leave, child: const Text('Sign out'))]));
}

/* ---------- frame ---------- */
List<(String, String, IconData)> tabs(College? c) => c == null ? [] : [
  if (c.personId != null) ...[('home', 'Home', Icons.home_outlined), ('duties', 'My duties', Icons.event_available_outlined), ('leave', 'Leave', Icons.flight_takeoff_outlined)],
  if (c.can('examday')) ('live', 'Exam day', Icons.sensors),
  if (c.can('leave.decide|requests')) ('requests', 'Requests', Icons.inbox_outlined),
  if (c.personId == null || !c.can('examday') && !c.can('leave.decide|requests')) ('me', 'Me', Icons.person_outline),
];
class Shell extends StatelessWidget {
  const Shell({super.key});
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, l = tabs(c), i = s.tab.clamp(0, l.length - 1), key = l[i].$1, n = c.toDecide.length + c.swapsToDecide.length;
    return Scaffold(
      appBar: AppBar(title: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [Text(c.settings['general']['app_name'], style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18)), Text(c.d['college']['name'], overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12))]),
        bottom: s.busy ? const PreferredSize(preferredSize: Size.fromHeight(3), child: LinearProgressIndicator(minHeight: 3)) : null,
        actions: [IconButton(tooltip: 'Notifications, ${c.unread} new', icon: Badge(isLabelVisible: c.unread > 0, label: Text('${c.unread}'), child: const Icon(Icons.notifications_outlined)), onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const Notices()))), if (!l.any((t) => t.$1 == 'me')) IconButton(tooltip: 'Me', icon: const Icon(Icons.person_outline), onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => Scaffold(appBar: AppBar(title: const Text('Me')), body: const Me()))))]),
      body: Column(children: [
        if (s.api?.demo == true) const _Strip('Demo with invented people', 'info'), if (s.offlineSince != null) _Strip('No connection. Showing what was saved ${ago(s.offlineSince, c.utc)}.', 'warn'),
        if ((c.settings['general']['notice'] ?? '') != '') _Strip(c.settings['general']['notice'], 'hi'),
        Expanded(child: RefreshIndicator(onRefresh: s.reload, child: KeyedSubtree(key: ValueKey(key), child: switch (key) { 'home' => const Home(), 'duties' => const Duties(), 'leave' => const Leave(), 'live' => const Live(), 'requests' => const Requests(), _ => const Me() }))),
      ]),
      bottomNavigationBar: l.length < 2 ? null : NavigationBar(selectedIndex: i, onDestinationSelected: (x) { s.tab = x; s.go(l[x].$1); }, destinations: [for (final t in l) NavigationDestination(icon: t.$1 == 'requests' && n > 0 ? Badge(label: Text('$n'), child: Icon(t.$3)) : Icon(t.$3), label: t.$2)]),
    );
  }
}
class _Strip extends StatelessWidget {
  const _Strip(this.text, this.tone); final String text, tone;
  @override Widget build(BuildContext context) => Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: Align(alignment: Alignment.centerLeft, child: Mark(text, tone)));
}
class _Page extends StatelessWidget { const _Page(this.children); final List<Widget> children; @override Widget build(BuildContext context) => ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(12, 12, 12, 28), children: children); }

/* ---------- faculty ---------- */
class DutyCard extends StatelessWidget {
  const DutyCard(this.x, {super.key}); final J x;
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, ses = c.sessionOf(x), rep = c.report(x), left = c.until(ses['date'], rep), check = c.canCheckIn(x), open = !c.over(x) && x['attendance'] == null, muted = Theme.of(context).colorScheme.onSurfaceVariant; final (st, tone) = c.state(x);
    Widget row(String a, Widget b) => Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [SizedBox(width: 92, child: Text(a, style: TextStyle(color: muted))), Expanded(child: b)]));
    Text v(String t) => Text(t, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15));
    return Panel(stripe: c.color(x), children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(child: Text(c.when(ses), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800))), Mark(st, tone)]), const SizedBox(height: 8),
      row('Duty', v(c.dutyName(x))), row('Place', v(c.place(x))), row('Report by', v(niceMin(rep) + (left > 0 && left < 600 ? ', in ${left >= 60 ? '${left ~/ 60} h ' : ''}${left % 60} min' : ''))), row('Until', v(niceMin(c.endOf(x)))), row('Exam', v(c.exam[x['exam_id']]?['name'] ?? '')),
      for (final p in c.contacts(x)) row('In charge', InkWell(onTap: p['phone'] == null ? null : () => launchUrl(Uri(scheme: 'tel', path: p['phone'])), child: v('${p['name']}${p['phone'] == null ? '' : ', ${p['phone']}'}'))),
      if ((x['decline_reason'] ?? '') != '' && x['status'] == 'declined') row('Your reason', v(x['decline_reason'])),
      if (open) Padding(padding: const EdgeInsets.only(top: 10), child: Wrap(spacing: 8, runSpacing: 6, children: [
        if (check) FilledButton.icon(icon: const Icon(Icons.how_to_reg), label: const Text('Check in'), onPressed: () async {
          final code = c.method(x) == 'code' ? await askText(context, title: 'Check in', text: s.api!.demo ? 'Type the number shown in the control room. In the demo any number works.' : 'Type the number shown in the control room.', label: 'Code', yes: 'Check in', number: true) : '';
          if (code == null) return; final r = await s.act('duty.checkin', {'duty_id': x['id'], 'code': code}); if (r != null) s.say(r is Map && r['late'] == true ? 'Checked in. You are marked late.' : 'Checked in. Thank you.');
        }),
        if (x['status'] == 'assigned') check ? OutlinedButton(onPressed: () => s.act('duty.confirm', {'duty_id': x['id']}, done: 'Confirmed'), child: const Text('Confirm')) : FilledButton(onPressed: () => s.act('duty.confirm', {'duty_id': x['id']}, done: 'Confirmed'), child: const Text('Confirm')),
        if (x['status'] == 'declined') OutlinedButton(onPressed: () => s.act('duty.confirm', {'duty_id': x['id']}, done: 'Confirmed'), child: const Text('I can come after all')),
        if (c.canSwap(x)) OutlinedButton.icon(icon: const Icon(Icons.repeat), label: const Text('Swap'), onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => SwapPage(x)))),
        if (x['status'] != 'declined') TextButton(onPressed: () async { final r = await askText(context, title: 'You cannot come?', text: 'The exam cell is told straight away and will find someone else.', label: 'Reason', yes: 'Tell the exam cell', danger: true); if (r != null) s.act('duty.decline', {'duty_id': x['id'], 'reason': r}, done: 'The exam cell has been told'); }, child: const Text('I cannot come')),
      ])),
    ]);
  }
}
class DutyLine extends StatelessWidget {
  const DutyLine(this.x, {super.key}); final J x;
  @override Widget build(BuildContext context) { final c = Scope.of(context).c!; final (st, tone) = c.state(x); return Padding(padding: const EdgeInsets.symmetric(vertical: 7), child: Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(c.when(c.sessionOf(x)), style: const TextStyle(fontWeight: FontWeight.w700)), Muted('${c.dutyName(x)}, ${c.place(x)}')])), Mark(st, tone)])); }
}
List<Widget> _offers(BuildContext context) { final s = Scope.of(context), c = s.c!; return [for (final o in c.offers) Panel(stripe: College.hex(c.settings['theme']['accent']), title: 'Can you take a duty?', children: [
  Text(c.noticeFor('offer', o['duty_id'])?['body'] ?? 'A colleague cannot come.'), Muted('Please answer within ${DateTime.parse(o['expires_at']).difference(c.utc).inMinutes.clamp(1, 999)} minutes.'), const SizedBox(height: 10),
  Wrap(spacing: 8, children: [FilledButton(onPressed: () => s.act('offer.answer', {'offer_id': o['id'], 'accept': true}, done: 'Thank you. The duty is yours.'), child: const Text('Yes, I can')), OutlinedButton(onPressed: () => s.act('offer.answer', {'offer_id': o['id'], 'accept': false}, done: 'Thank you for answering'), child: const Text('No'))])])]; }
List<Widget> _asks(BuildContext context) { final s = Scope.of(context), c = s.c!; return [for (final w in c.asks) Panel(stripe: College.hex(c.settings['theme']['accent']), title: '${c.nameOf(w['from_person'])} asks to swap', children: [
  Text(c.noticeFor('swap', w['duty_id'])?['body'] ?? _dutyText(c, w['duty_id'])), if (c.duty[w['other_duty_id']] != null) Text('In return they take yours: ${_dutyText(c, w['other_duty_id'])}.') else const Text('They ask you to take it over.'), if ((w['reason'] ?? '') != '') Muted('Reason: ${w['reason']}'), const SizedBox(height: 10),
  Wrap(spacing: 8, children: [FilledButton(onPressed: () => s.act('swap.answer', {'swap_id': w['id'], 'accept': true}, done: 'You agreed'), child: const Text('Agree')), OutlinedButton(onPressed: () => s.act('swap.answer', {'swap_id': w['id'], 'accept': false}, done: 'You said no'), child: const Text('No, sorry'))])])]; }
String _dutyText(College c, String? id) { final x = c.duty[id]; return x == null || c.session[x['session_id']] == null ? '' : '${c.dutyName(x)}, ${c.when(c.sessionOf(x))}, ${c.place(x)}'; }

class Home extends StatelessWidget {
  const Home({super.key});
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, next = c.next, first = '${c.me['name']}'.split(' ').first, note = '${c.settings['general']['team_note'] ?? ''}';
    Widget big(String n, String l) => Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(n, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)), Muted(l)]));
    String num1(double v) => v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(1);
    // The exam cell chooses these cards and their order in the admin panel.
    final cards = <String, List<Widget> Function()>{
      'next': () => [next.isEmpty ? const Panel(children: [Nothing(Icons.event_available_outlined, 'No duties waiting for you', 'You will get a notification when you are given one.')]) : DutyCard(next.first)],
      'offers': () => _offers(context), 'swaps': () => _asks(context),
      'upcoming': () => next.length < 2 ? [] : [Panel(title: 'After that', children: [for (final x in next.skip(1).take(5)) DutyLine(x)])],
      'share': () => [Panel(title: 'Your share so far', children: [Row(children: [big('${c.mine.length}', 'duties'), big(num1(c.mine.fold(0, (n, x) => n + c.points(x))), 'points'), big('${c.mine.where((x) => const ['present', 'late'].contains(x['attendance'])).length}', 'attended')])])],
      'notice': () => note == '' ? [] : [Panel(title: 'From the exam cell', children: [Text(note)])],
      'notices': () => c.notices.isEmpty ? [] : [Panel(title: 'Latest notifications', children: [for (final n in c.notices.take(4)) _Notice(n)])],
    };
    return _Page([Padding(padding: const EdgeInsets.fromLTRB(2, 4, 2, 12), child: Text('Hello, $first', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800))), for (final k in c.settings['app_home'] as List) if (k['on'] == true) ...?cards[k['key']]?.call()]);
  }
}
class Duties extends StatelessWidget {
  const Duties({super.key});
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, sw = c.swaps.take(10).toList(); const st = {'requested': ('Waiting for an answer', 'hi'), 'accepted': ('Waiting for the exam cell', 'info'), 'approved': ('Done', 'ok'), 'rejected': ('Not possible', 'bad'), 'cancelled': ('Cancelled', 'mute')};
    return _Page([..._offers(context), ..._asks(context), for (final x in c.next) DutyCard(x), if (c.next.isEmpty) const Panel(children: [Nothing(Icons.event_available_outlined, 'No duties waiting for you')]),
      if (sw.isNotEmpty) Panel(title: 'My swaps', children: [for (final w in sw) Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(w['from_person'] == c.personId ? 'You asked ${c.nameOf(w['to_person'])}' : '${c.nameOf(w['from_person'])} asked you', style: const TextStyle(fontWeight: FontWeight.w700)), Mark(st[w['status']]!.$1, st[w['status']]!.$2)])), if (w['from_person'] == c.personId && const ['requested', 'accepted'].contains(w['status'])) TextButton(onPressed: () => s.act('swap.cancel', {'swap_id': w['id']}, done: 'Cancelled'), child: const Text('Cancel'))]))]),
      if (c.past.isNotEmpty) Panel(title: 'Done', children: [for (final x in c.past) DutyLine(x)])]);
  }
}
class SwapPage extends StatefulWidget { const SwapPage(this.x, {super.key}); final J x; @override State<SwapPage> createState() => _SwapPage(); }
class _SwapPage extends State<SwapPage> {
  List<J>? l; String err = '', q = ''; final why = TextEditingController(); bool asked = false;
  @override void didChangeDependencies() { super.didChangeDependencies(); if (!asked) { asked = true; Scope.of(context).api!.act('swap.options', {'duty_id': widget.x['id']}).then((r) { if (mounted) setState(() => l = (r as List).map((x) => Map<String, dynamic>.from(x)).toList()); }, onError: (Object e) { if (mounted) setState(() => err = '$e'); }); } }
  Future<void> send(J p, [String? other]) async { final nav = Navigator.of(context); if (await Scope.of(context).act('swap.request', {'duty_id': widget.x['id'], 'to_person': p['person_id'], 'other_duty_id': other, 'reason': why.text.trim()}, done: 'Asked. You will hear when they answer.') != null) nav.pop(); }
  @override Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: const Text('Who can swap with you')), body: ListView(padding: const EdgeInsets.all(14), children: [
    Text(_dutyText(Scope.of(context).c!, widget.x['id']), style: const TextStyle(fontWeight: FontWeight.w700)), const SizedBox(height: 4), const Muted('Only people who are really free are listed.'), const SizedBox(height: 12),
    TextField(controller: why, decoration: const InputDecoration(labelText: 'Reason, optional')), const SizedBox(height: 10), TextField(onChanged: (v) => setState(() => q = v.toLowerCase()), decoration: const InputDecoration(labelText: 'Find a name', prefixIcon: Icon(Icons.search))), const SizedBox(height: 10),
    if (err != '') Text(err, style: TextStyle(color: Theme.of(context).colorScheme.error)) else if (l == null) const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator())) else if (l!.isEmpty) const Nothing(Icons.group_off_outlined, 'Nobody is free to swap this duty') else
      for (final p in l!.where((p) => '${p['name']}'.toLowerCase().contains(q))) Panel(children: [Text('${p['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)), Muted('${p['department']}'), const SizedBox(height: 6), Wrap(spacing: 8, runSpacing: 6, children: [for (final t in (p['trade'] as List).take(4)) OutlinedButton(onPressed: () => send(p, t['duty_id']), child: Text('Trade for ${t['date']}, ${t['time']}')), if (p['give'] == true) TextButton(onPressed: () => send(p), child: const Text('Ask them to take it'))])]),
  ]));
}

class Leave extends StatelessWidget {
  const Leave({super.key});
  @override Widget build(BuildContext context) {
    final c = Scope.of(context).c!, l = c.leave;
    return _Page([FilledButton.icon(icon: const Icon(Icons.add), label: const Text('Ask for leave'), onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const LeaveForm()))), const SizedBox(height: 12),
      Panel(title: 'My leave', children: [for (final a in l) _LeaveLine(a, own: true), if (l.isEmpty) const Nothing(Icons.flight_takeoff_outlined, 'No leave yet', 'Ask here and the right people are told.')]), const _Wishes()]);
  }
}
class _LeaveLine extends StatelessWidget {
  const _LeaveLine(this.a, {this.own = false}); final J a; final bool own;
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!; const st = {'requested': ('Waiting', 'hi'), 'approved': ('Approved', 'ok'), 'rejected': ('Not approved', 'bad'), 'cancelled': ('Cancelled', 'mute')}; final (t, tone) = st[a['status']]!;
    return Padding(padding: const EdgeInsets.symmetric(vertical: 7), child: Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(niceDate(a['from_date']) + (a['to_date'] == a['from_date'] ? '' : ' to ${niceDate(a['to_date'])}'), style: const TextStyle(fontWeight: FontWeight.w700)), Muted([c.leaveKind(a['kind']), if ((a['reason'] ?? '') != '') a['reason'], if ((a['decide_note'] ?? '') != '') 'Note: ${a['decide_note']}'].join('. ')), Mark(t, tone)])),
      if (own && const ['requested', 'approved'].contains(a['status'])) TextButton(onPressed: () async { if (await askYes(context, 'Cancel this leave?', 'The exam cell will see that you are free again.', 'Yes, cancel it', danger: true)) s.act('leave.cancel', {'leave_id': a['id']}, done: 'Cancelled'); }, child: const Text('Cancel'))]));
  }
}
class LeaveForm extends StatefulWidget { const LeaveForm({super.key}); @override State<LeaveForm> createState() => _LeaveForm(); }
class _LeaveForm extends State<LeaveForm> {
  String? kind; String? from, to, t1, t2; final why = TextEditingController(), ref = TextEditingController();
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, kinds = (c.settings['leave_kinds'] as List).cast<Map>(); kind ??= kinds.first['key']; from ??= c.today; to ??= c.today;
    Widget pick(String label, String value, VoidCallback go, {VoidCallback? clear}) => InkWell(onTap: go, child: InputDecorator(decoration: InputDecoration(labelText: label, suffixIcon: clear == null ? const Icon(Icons.edit_calendar_outlined) : IconButton(tooltip: 'Clear', icon: const Icon(Icons.close), onPressed: clear)), child: Text(value)));
    Future<void> date(bool a) async { final d = await showDatePicker(context: context, initialDate: day(a ? from! : to!), firstDate: DateTime.utc(c.now.year - 1), lastDate: DateTime.utc(c.now.year + 2)); if (d != null) setState(() { final v = iso(d); if (a) { from = v; if (to!.compareTo(v) < 0) to = v; } else { to = v.compareTo(from!) < 0 ? from : v; } }); }
    Future<void> time(bool a) async { final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: a ? 10 : 13, minute: 0)); if (t != null) setState(() { final v = '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}'; if (a) { t1 = v; } else { t2 = v; } }); }
    return Scaffold(appBar: AppBar(title: const Text('Ask for leave')), body: ListView(padding: const EdgeInsets.all(16), children: [
      DropdownButtonFormField<String>(initialValue: kind, isExpanded: true, decoration: const InputDecoration(labelText: 'Kind'), items: [for (final k in kinds) DropdownMenuItem(value: k['key'] as String, child: Text('${k['name']}'))], onChanged: (v) => setState(() => kind = v)), const SizedBox(height: 14),
      Row(children: [Expanded(child: pick('From', niceDate(from!), () => date(true))), const SizedBox(width: 10), Expanded(child: pick('To', niceDate(to!), () => date(false)))]), const SizedBox(height: 14),
      Row(children: [Expanded(child: pick('From time', t1 == null ? 'Whole day' : niceTime(t1!), () => time(true), clear: t1 == null ? null : () => setState(() => t1 = t2 = null))), const SizedBox(width: 10), Expanded(child: pick('To time', t2 == null ? 'Whole day' : niceTime(t2!), () => time(false)))]), const SizedBox(height: 14),
      TextField(controller: why, minLines: 2, maxLines: 5, decoration: const InputDecoration(labelText: 'Reason')), const SizedBox(height: 14), TextField(controller: ref, decoration: const InputDecoration(labelText: 'Order or certificate number, optional')), const SizedBox(height: 18),
      FilledButton(onPressed: s.busy ? null : () async { final nav = Navigator.of(context), r = await s.act('leave.request', {'kind': kind, 'from_date': from, 'to_date': to, 'from_time': t1 ?? '', 'to_time': t2 ?? '', 'reason': why.text.trim(), 'ref': ref.text.trim()}); if (r != null) { s.say(r is Map && r['status'] == 'approved' ? 'Saved' : 'Sent for approval'); nav.pop(); } }, child: const Text('Send'))]));
  }
}
class _Wishes extends StatefulWidget { const _Wishes(); @override State<_Wishes> createState() => _WishesState(); }
class _WishesState extends State<_Wishes> {
  Set<int>? d; Set<String>? n;
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, p = (c.person[c.personId]?['prefs'] as Map?) ?? {}; d ??= {...((p['avoid_days'] as List?) ?? []).cast<int>()}; n ??= {...((p['avoid_sessions'] as List?) ?? []).cast<String>()}; final names = {for (final x in c.settings['general']['sessions'] as List) '${x['label']}'};
    return Panel(title: 'Days you would rather avoid', children: [const Muted('A wish, not a promise. It is respected when possible.'), const SizedBox(height: 8), Wrap(spacing: 6, runSpacing: 2, children: [for (var i = 1; i <= 6; i++) FilterChip(label: Text(days[i - 1].substring(0, 3)), selected: d!.contains(i), onSelected: (v) => setState(() => v ? d!.add(i) : d!.remove(i))), for (final x in names) FilterChip(label: Text(x), selected: n!.contains(x), onSelected: (v) => setState(() => v ? n!.add(x) : n!.remove(x)))]), const SizedBox(height: 8), OutlinedButton(onPressed: () => s.act('prefs.save', {'avoid_days': d!.toList()..sort(), 'avoid_sessions': n!.toList()}, done: 'Saved'), child: const Text('Save wishes'))]);
  }
}

/* ---------- running the exam ---------- */
class Live extends StatefulWidget { const Live({super.key}); @override State<Live> createState() => _Live(); }
class _Live extends State<Live> {
  String? id; bool todo = false;
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, l = c.openSessions;
    if (l.isEmpty) return const _Page([Panel(children: [Nothing(Icons.sensors, 'Nothing is published yet', 'Published sessions show up here on the day.')])]);
    final ses = l.where((x) => x['id'] == id).firstOrNull ?? l.where((x) => c.until(x['date'], mins(x['end_time'])) > -30).firstOrNull ?? l.last, all = c.seats(ses['id']), seats = all.where((x) => x['person_id'] != null).toList(), here = seats.where((x) => const ['present', 'late'].contains(x['attendance'])).length, wait = seats.where((x) => x['attendance'] == null && x['status'] != 'declined').toList(), gone = all.where((x) => x['person_id'] == null || x['attendance'] == 'absent' || x['status'] == 'declined').toList(), code = '${ses['checkin_code'] ?? ''}';
    return _Page([
      DropdownButtonFormField<String>(initialValue: ses['id'], key: ValueKey(ses['id']), isExpanded: true, decoration: const InputDecoration(labelText: 'Session'), items: [for (final x in l) DropdownMenuItem(value: x['id'] as String, child: Text(c.sessionName(x)))], onChanged: (v) => setState(() => id = v)), const SizedBox(height: 12),
      Panel(children: [Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('$here of ${seats.length}', style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800)), Muted('have arrived. ${niceTime(ses['start_time'])} to ${niceTime(ses['end_time'])}')])), Column(children: [if (code != '') Text(code, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, letterSpacing: 3)), TextButton(onPressed: () => s.act('session.code', {'session_id': ses['id']}, done: 'New check-in code'), child: Text(code == '' ? 'Start check-in' : 'New code'))])]), const SizedBox(height: 8), LinearProgressIndicator(value: seats.isEmpty ? 0 : here / seats.length, minHeight: 8, borderRadius: BorderRadius.circular(8))]),
      if (gone.isNotEmpty) Panel(stripe: 0xffad0f28, title: '${gone.length} ${gone.length == 1 ? 'place needs' : 'places need'} someone', children: [for (final x in gone) Text('${c.dutyName(x)}, ${c.place(x)}${x['person_id'] == null ? '' : ': ${c.nameOf(x['person_id'])} ${x['status'] == 'declined' ? 'cannot come' : 'is absent'}'}'), const SizedBox(height: 4), const Muted('Choose a replacement on the web panel, where you see who is free.')]),
      Row(children: [FilterChip(label: Text('Not here yet (${wait.length})'), selected: todo, onSelected: (v) => setState(() => todo = v))]), const SizedBox(height: 8),
      for (final x in todo ? wait : seats) Panel(stripe: c.color(x), children: [Row(children: [Expanded(child: Text(c.nameOf(x['person_id']), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))), if (c.person[x['person_id']]?['phone'] != null) IconButton(tooltip: 'Call', icon: const Icon(Icons.call_outlined), onPressed: () => launchUrl(Uri(scheme: 'tel', path: '${c.person[x['person_id']]!['phone']}'))), Mark(c.state(x).$1, c.state(x).$2)]), Muted('${c.dutyName(x)}, ${c.place(x)}'), const SizedBox(height: 8),
        SegmentedButton<String>(emptySelectionAllowed: true, showSelectedIcon: false, segments: const [ButtonSegment(value: 'present', label: Text('Present')), ButtonSegment(value: 'late', label: Text('Late')), ButtonSegment(value: 'absent', label: Text('Absent'))], selected: {if (x['attendance'] != null) '${x['attendance']}'}, onSelectionChanged: (v) => s.act('duty.checkin', {'duty_id': x['id'], 'state': v.isEmpty ? null : v.first}))]),
      if (seats.isEmpty) const Panel(children: [Nothing(Icons.groups_outlined, 'Nobody is on duty here yet')]),
    ]);
  }
}
class Requests extends StatelessWidget {
  const Requests({super.key});
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c!, l = c.toDecide, w = c.swapsToDecide;
    Widget two(Future<void> Function() yes, Future<void> Function(String) no) => Padding(padding: const EdgeInsets.only(top: 10), child: Wrap(spacing: 8, children: [FilledButton(onPressed: yes, child: const Text('Approve')), OutlinedButton(onPressed: () async { final n = await askText(context, title: 'Do not approve?', label: 'Note, optional', yes: 'Do not approve', required: false, danger: true); if (n != null) await no(n); }, child: const Text('No'))]));
    return _Page([
      for (final a in l) Panel(title: c.nameOf(a['person_id']), children: [Muted(c.deptOf(a['person_id'])), _LeaveLine(a), two(() => s.act('leave.decide', {'leave_id': a['id'], 'ok': true, 'note': ''}, done: 'Approved'), (n) => s.act('leave.decide', {'leave_id': a['id'], 'ok': false, 'note': n}, done: 'Not approved'))]),
      for (final x in w) Panel(title: '${c.nameOf(x['from_person'])} and ${c.nameOf(x['to_person'])} swap', children: [Text(_dutyText(c, x['duty_id'])), if (x['other_duty_id'] != null) Text('for ${_dutyText(c, x['other_duty_id'])}'), if ((x['reason'] ?? '') != '') Muted('${x['reason']}'), two(() => s.act('swap.decide', {'swap_id': x['id'], 'ok': true}, done: 'Swapped. Both have been told.'), (n) => s.act('swap.decide', {'swap_id': x['id'], 'ok': false, 'note': n}, done: 'Both have been told'))]),
      if (l.isEmpty && w.isEmpty) const Panel(children: [Nothing(Icons.check_circle_outline, 'Nothing is waiting for you')]),
    ]);
  }
}

/* ---------- notifications and me ---------- */
class _Notice extends StatelessWidget {
  const _Notice(this.n); final J n;
  @override Widget build(BuildContext context) => Padding(padding: const EdgeInsets.symmetric(vertical: 7), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${n['title']}', style: TextStyle(fontWeight: n['read_at'] == null ? FontWeight.w800 : FontWeight.w600)), if ('${n['body']}' != '') Text('${n['body']}'), Muted(ago(n['created_at'], Scope.of(context).c!.utc))]));
}
class Notices extends StatelessWidget {
  const Notices({super.key});
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c; if (c == null) return const Scaffold();
    return Scaffold(appBar: AppBar(title: const Text('Notifications'), actions: [if (c.unread > 0) TextButton(style: TextButton.styleFrom(foregroundColor: Theme.of(context).appBarTheme.foregroundColor), onPressed: () async { try { await s.api!.read([for (final n in c.notices) if (n['read_at'] == null) n['id'] as String]); await s.reload(); } catch (e) { s.say('$e', bad: true); } }, child: const Text('Mark all read'))]),
      body: _Page([Panel(children: [for (final n in c.notices) _Notice(n), if (c.notices.isEmpty) const Nothing(Icons.notifications_none, 'Nothing yet')])]));
  }
}
class Me extends StatelessWidget {
  const Me({super.key});
  @override Widget build(BuildContext context) {
    final s = Scope.of(context), c = s.c; if (c == null) return const SizedBox();
    return _Page([
      Panel(title: '${c.me['name']}', children: [Muted([c.roleName(c.role), c.deptOf(c.personId)].where((x) => x != '').join(', ')), if ((c.me['email'] ?? '') != '') Muted('${c.me['email']}')]),
      if (c.can('duties.view|records.edit')) const Panel(title: 'Planning', children: [Text('Making exams, the duty board, rules and layout are done on the web panel, where there is room to see everything.')]),
      Panel(title: 'Notifications', children: [ValueListenableBuilder(valueListenable: Push.status, builder: (_, t, _) => Text(s.api!.demo ? 'Off in the demo.' : t == '' ? 'Checking.' : t))]),
      if (s.api!.demo) Panel(title: 'Demo', children: [Wrap(spacing: 8, runSpacing: 8, children: [OutlinedButton(onPressed: () { Navigator.popUntil(context, (r) => r.isFirst); s.demo('faculty'); }, child: const Text('See it as faculty')), OutlinedButton(onPressed: () { Navigator.popUntil(context, (r) => r.isFirst); s.demo('controller'); }, child: const Text('See it as exam cell'))])]),
      OutlinedButton.icon(icon: const Icon(Icons.logout), label: Text(s.api!.demo ? 'Leave the demo' : 'Sign out'), onPressed: () { Navigator.popUntil(context, (r) => r.isFirst); s.leave(); }),
    ]);
  }
}
