// Arabic / English interface. Static text uses data-i18n attributes in index.html; dynamic text uses t().
// Data (IDs, contract names, JSON envelopes, agent log lines) stays as the system produced it.
const I18N = {
  en: {
    'app.title': 'Palestine Smart Waste',
    'app.subtitle': 'Smart City Multi-Agent Ecosystem',
    'app.footer': 'Synthetic data only · no real collection, dispatch or physical control · Waste Management Team (PPU)',
    'hdr.eid': 'Eid mode', 'hdr.eid_title': 'Ramadan / Eid: waste grows faster (Prediction agent)',
    'hdr.reset': 'Reset demo', 'hdr.reset_title': 'Reset the demo database', 'hdr.sim_clock': 'simulation clock', 'hdr.offline': 'offline',
    'tab.dashboard': 'Dashboard', 'tab.cases': '▶ Case Runner', 'tab.agents': 'AI Agents', 'tab.actions': 'Residents & Crew', 'tab.integration': 'Integration', 'tab.scenarios': 'Scenarios',
    'dash.map': 'City map · Hebron (synthetic)', 'dash.truck': 'truck', 'dash.containers': 'Containers', 'dash.plan': 'Plan collection now',
    'dash.activity': 'Latest agent activity', 'dash.activity_note': 'every step is also sent to the platform as agent_activity',
    'dash.map_fallback': 'Map tiles need internet (Leaflet + OpenStreetMap).<br>Everything else works offline.',
    'dash.picked': 'Location picked: {lat}, {lon} (open "Residents & Crew" to send the report)',
    'dash.route_requested': 'Route requested ({n} stops)', 'dash.nothing': 'Nothing to collect', 'dash.reset_confirm': 'Reset the demo database to the starting data?',
    'dash.route_info': 'ETA {eta} min · planned load {load} kg · road v{v} · route by Transportation T5 (R06)',
    'kpi.containers': 'Containers', 'kpi.full': 'Full (≥80%)', 'kpi.hold': 'On hold', 'kpi.reports': 'Open reports', 'kpi.collected': 'Collected today', 'kpi.msgs': 'Hub messages',
    'th.container': 'Container', 'th.fill': 'Fill', 'th.status': 'Status', 'th.full_in': 'Full in', 'unit.h': 'h', 'unit.kg': 'kg', 'unit.min': 'min',
    'tip.full_in': 'full in ~{h} h', 'tip.hold': 'HOLD', 'tip.load': 'load', 'tip.traffic': 'traffic',
    'st.normal': 'normal', 'st.almost_full': 'almost full', 'st.full': 'full', 'st.overflowing': 'overflowing', 'st.hold': 'on hold',
    'st.idle': 'idle', 'st.active': 'active', 'st.processing': 'processing', 'st.waiting': 'waiting', 'st.sending': 'sending', 'st.completed': 'completed', 'st.error': 'error', 'st.offline': 'offline',
    'st.assigned': 'assigned', 'st.in_progress': 'in progress', 'st.replaced': 'replaced',
    'case.intro': '<b>SCN-waste-market (R06).</b> Load a case file or type the same inputs by hand. Both use the same workflow (B1 → B2 → B3 → B4 → Transportation T5 → B4 → B5) and must give the same decision. Every run starts from the same clean state at the fixed simulation time in the case, so cases can run in any order. A broken file is rejected before anything changes.',
    'case.json_tab': 'JSON file', 'case.manual_tab': 'Manual entry', 'case.load': 'Load', 'case.upload': 'Upload .json', 'case.text_ph': 'Choose a case file or paste JSON here',
    'case.run_json': '▶ Run JSON case', 'case.to_manual': 'Copy inputs to manual form', 'case.outcome': 'Outcome', 'case.no_run': 'Run a case to see the decision.',
    'case.inputs': 'Loaded inputs', 'case.inputs_note': 'what the server actually used', 'case.compare': 'Expected vs actual',
    'case.agents': 'Participating agents and their actions', 'case.agents_note': "from agent_activity with this run's correlation_id",
    'case.msgs': 'Partner messages (through the Hub)', 'case.msgs_note': 'click a row to see the envelope', 'case.running': 'Running… (agents are working)',
    'case.cannot_copy': 'Cannot copy: the text is not valid JSON ({err}).',
    'm.sim_time': 'Simulation time (fixed)', 'm.horizon': 'Horizon (h)', 'm.capacity': 'Truck capacity (kg)', 'm.load': 'Truck load now (kg)',
    'm.closed': 'SEG-DEMO-01 closed (Transportation T2 sends road.closed)', 'm.eid': 'Eid mode (waste grows faster)', 'm.report': 'Resident report', 'm.report_text': 'Report text',
    'm.lat': 'Report lat', 'm.lon': 'Report lon', 'm.t5': 'How T5 answers (mock Hub)', 'm.t5_route': 'valid route', 'm.t5_dup': 'route with a repeated stop', 'm.t5_unav': 'service unavailable',
    'm.dup': 'Repeated stop', 'm.first_stop': '(first stop)', 'm.run': '▶ Run manual entry', 'm.download': 'Download as JSON', 'm.use': 'Use', 'm.rate': 'Rate %/h', 'm.fill': 'Fill %',
    'o.ROUTE_ACCEPTED': 'Route accepted', 'o.ROUTE_REJECTED': 'Route rejected', 'o.ROUTE_UNAVAILABLE': 'No route: service unavailable', 'o.NO_COLLECTION_NEEDED': 'No collection needed', 'o.WAITING': 'Waiting for Transportation',
    'o.no_code': 'no failure code', 'o.repeated': 'Repeated stop:', 'o.why': 'Why', 'o.next': 'What happens next', 'o.requested': 'Requested stops (B4)', 'o.returned': 'T5 returned',
    'o.no_route': 'no route', 'o.load': 'Truck load', 'o.left': 'left for next trip', 'o.avoided': 'Avoided segments', 'o.none': 'none', 'o.final': 'Final result',
    'o.attempts': 'Attempts', 'o.attempt': 'Attempt {n}', 'o.retry': '(retry)', 'o.sim': 'Simulation time', 'o.download': 'Download run log', 'o.manual': 'Manual entry', 'o.json': 'JSON',
    'in.sim': 'Simulation time', 'in.truck': 'Truck', 'in.capacity': 'capacity', 'in.load': 'load', 'in.closures': 'Road closures (T2)', 'in.report': 'Resident report (B2)',
    'in.horizon': 'Horizon / Eid mode', 'in.t5': 'T5 answer (mock)', 'in.on': 'on', 'in.off': 'off', 'in.priority': 'B3 priority', 'in.not_selected': 'not selected', 'in.full_in': 'full in {h} h',
    'cmp.match': '✔ Actual result matches the expected result', 'cmp.differ': '✘ Actual result differs from the expected result', 'cmp.field': 'Field', 'cmp.expected': 'Expected', 'cmp.actual': 'Actual',
    'cmp.manual': 'This input has no "expected" block (manual entry). The badge above compares it with the last JSON run.',
    'eq.badge': 'JSON ({id}) vs manual: inputs {inputs} · decision {decision}', 'eq.same': 'same', 'eq.different': 'different', 'eq.same_f': 'same', 'eq.different_f': 'different', 'eq.none': 'Run the same inputs as JSON and manually to compare.',
    'ag.none': 'did not take part', 'ag.flow': 'Workflow & partner links', 'ag.flow_note': 'lines light up when agents exchange data', 'ag.feed': 'Activity feed', 'ag.all': 'All agents',
    'ag.platform_note': 'every step → platform (Global Agent Network) as agent_activity',
    'msg.dir': 'Dir', 'msg.contract': 'Contract', 'msg.type': 'Type', 'msg.partner': 'Partner', 'msg.status': 'Status', 'msg.outcome': 'Outcome', 'msg.out': '⬆ out', 'msg.in': '⬇ in', 'msg.time': 'Time',
    'rc.report': 'Report a problem', 'rc.resident': 'Resident', 'rc.report_note': 'Handled by B2 Citizen Reports. Pick the location on the map below, or choose a container.',
    'rc.map_hint': 'Click the map where the problem is, or click a container. You can drag the 📍 pin.',
    'rc.picked': '📍 Location set: {lat}, {lon}. Drag the pin or click again to change it.', 'dash.report_here': '📍 Report a problem here',
    'rc.desc': 'Description (Arabic or English)', 'rc.near': 'Near container', 'rc.pick': '(pick on map)', 'rc.lat': 'Lat', 'rc.lon': 'Lon', 'rc.photo': 'Photo (name only, demo)', 'rc.send': 'Send report',
    'rc.status': 'Container status', 'rc.crew': 'Crew round', 'rc.status_note': 'Handled by B1 Bin Monitoring. Smoke opens an incident and holds collection until Emergency reviews it.',
    'rc.container': 'Container', 'rc.fill': 'Fill level:', 'rc.smoke': 'Smoke / burning seen', 'rc.send_status': 'Send status', 'rc.guide': 'Sorting guide', 'rc.ask': 'Ask',
    'rc.services': 'Services', 'rc.weights': 'Aggregate weights → Education (R24)', 'rc.publish': 'Publish last 24 h', 'rc.medical': 'Medical waste (R12) · dedicated mock service',
    'rc.organic': 'Organic pickups (R28) & Energy intake (R17)', 'rc.summaries': 'Published summaries', 'rc.reports': 'Reports',
    'rc.none_med': 'none yet (run SCN-medical-waste)', 'rc.none_org': 'none yet (run SCN-organic-intake)', 'rc.none': 'none yet', 'rc.containers': 'containers', 'rc.pickup': 'pickup', 'rc.intake': 'intake',
    'rc.r_report': 'Report', 'rc.r_category': 'Category', 'rc.r_reliability': 'Reliability', 'rc.r_state': 'State', 'rc.r_review': 'Review', 'rc.r_time': 'Time',
    'rc.report_ok': '{id}: {cat} ({type}){at} · {state}{merged}', 'rc.at': ' at {bin}', 'rc.merged': ' → merged into {id}',
    'rc.smoke_ok': 'Smoke at {bin}: incident {inc}, collection on hold, report {rep} sent to Emergency (R26)',
    'rc.published': 'Published {id}: {kg} kg', 'rc.change': ' (change {kg} kg, {pct}%)', 'rc.not_sent': 'Not sent: {err}',
    'in.hub': 'Hub connection', 'in.check': 'Check Hub now', 'in.outage': 'Simulate Hub outage (mock)', 'in.hub_note': 'Mode, URL, health and the relationships enabled for this module.',
    'in.rels': 'Relationships (Waste)', 'in.rels_note': 'Phase 1: R06, R24 · Phase 2: R12, R17, R21, R26, R28. Partner status stays NOT TESTED until a joint test with the real team.',
    'in.log': 'Message log (via Hub)', 'in.log_note': 'click a row for the JSON envelope', 'in.fleet': 'show fleet positions', 'in.tasks': 'Tasks', 'in.select_msg': 'Select a message to see its envelope.',
    'in.checking': 'Checking…', 'in.reachable': '🟢 Hub reachable', 'in.unreachable': '🔴 Hub not reachable', 'in.mode': 'mode', 'in.cursor': 'cursor', 'in.last_error': 'last error',
    'in.enabled': 'Enabled relationships:', 'in.enabled_note': 'A task or event on any other R ID is not sent; the adapter answers SERVICE_UNAVAILABLE (503) locally.',
    'in.outage_on': 'Simulated Hub outage ON: sends retry with the same message_id (2 s, 10 s, 30 s), then fail visibly; failed events are resent when the Hub is back.',
    'in.outage_off': 'Hub outage OFF. Failed events are resent with the same message_id on the next poll.',
    'rel.rid': 'R ID', 'rel.partner': 'Partner', 'rel.phase': 'Phase', 'rel.contracts': 'Contracts (direction)', 'rel.msgs': 'Msgs', 'rel.mock': 'Mock scenario', 'rel.partner_test': 'Partner test',
    'rel.not_run': 'not run', 'rel.pass': 'pass', 'rel.fail': 'fail', 'rel.not_tested': 'NOT TESTED',
    'task.role': 'Role', 'task.task': 'Task', 'task.with': 'With',
    'sc.intro': 'Waste scenario assignments from the Shared Technical Reference §10. In mock mode the partner side is simulated so we can test our side now. Each run checks the acceptance rules, for the success path and the failure path.',
    'sc.flow': 'Flow:', 'sc.accept': 'Acceptance:', 'sc.failure': 'Failure path:', 'sc.run_ok': '▶ Run success', 'sc.run_fail': '▶ Run failure',
    'sc.running': 'Running… watch the AI Agents tab and the map.', 'sc.not_run': 'Not run yet.', 'sc.passed': 'PASSED', 'sc.failed': 'FAILED', 'sc.success': 'success', 'sc.failure_v': 'failure',
    'err.json': 'The file is not valid JSON{where}. Nothing was changed; the previous result is kept.', 'err.where': ' at line {l}, column {c}',
    'err.case': 'The case has {n} problem(s). Nothing was changed; the previous result is kept.',
  },
  ar: {
    'app.title': 'فلسطين للنفايات الذكية',
    'app.subtitle': 'منظومة المدينة الذكية متعددة الوكلاء',
    'app.footer': 'بيانات تجريبية فقط · لا يوجد جمع أو إرسال أو تحكم فعلي · فريق إدارة النفايات (جامعة بوليتكنك فلسطين)',
    'hdr.eid': 'وضع العيد', 'hdr.eid_title': 'رمضان / العيد: النفايات تزداد أسرع (وكيل التنبؤ)',
    'hdr.reset': 'إعادة العرض', 'hdr.reset_title': 'إعادة قاعدة بيانات العرض', 'hdr.sim_clock': 'ساعة المحاكاة', 'hdr.offline': 'غير متصل',
    'tab.dashboard': 'لوحة التحكم', 'tab.cases': '▶ مشغّل الحالات', 'tab.agents': 'الوكلاء الأذكياء', 'tab.actions': 'السكان والطواقم', 'tab.integration': 'الربط', 'tab.scenarios': 'السيناريوهات',
    'dash.map': 'خريطة المدينة · الخليل (بيانات تجريبية)', 'dash.truck': 'شاحنة', 'dash.containers': 'الحاويات', 'dash.plan': 'خطّط الجمع الآن',
    'dash.activity': 'آخر نشاط للوكلاء', 'dash.activity_note': 'كل خطوة تُرسل أيضاً للمنصة كـ agent_activity',
    'dash.map_fallback': 'صور الخريطة تحتاج إنترنت (Leaflet + OpenStreetMap).<br>كل شيء آخر يعمل بدون إنترنت.',
    'dash.picked': 'تم اختيار الموقع: {lat}، {lon} (افتح "السكان والطواقم" لإرسال البلاغ)',
    'dash.route_requested': 'تم طلب مسار ({n} محطات)', 'dash.nothing': 'لا يوجد ما يُجمع', 'dash.reset_confirm': 'إعادة قاعدة بيانات العرض إلى البيانات الأولية؟',
    'dash.route_info': 'الوصول خلال {eta} دقيقة · الحمولة المخططة {load} كغم · نسخة الطرق v{v} · المسار من قطاع المواصلات T5 (R06)',
    'kpi.containers': 'الحاويات', 'kpi.full': 'ممتلئة (≥80%)', 'kpi.hold': 'موقوفة', 'kpi.reports': 'بلاغات مفتوحة', 'kpi.collected': 'جُمع اليوم', 'kpi.msgs': 'رسائل الـ Hub',
    'th.container': 'الحاوية', 'th.fill': 'الامتلاء', 'th.status': 'الحالة', 'th.full_in': 'تمتلئ خلال', 'unit.h': 'س', 'unit.kg': 'كغم', 'unit.min': 'دقيقة',
    'tip.full_in': 'تمتلئ خلال ~{h} ساعة', 'tip.hold': 'موقوفة', 'tip.load': 'الحمولة', 'tip.traffic': 'الازدحام',
    'st.normal': 'عادية', 'st.almost_full': 'شبه ممتلئة', 'st.full': 'ممتلئة', 'st.overflowing': 'فائضة', 'st.hold': 'موقوفة',
    'st.idle': 'خامل', 'st.active': 'نشط', 'st.processing': 'يعالج', 'st.waiting': 'بانتظار', 'st.sending': 'يرسل', 'st.completed': 'مكتمل', 'st.error': 'خطأ', 'st.offline': 'غير متصل',
    'st.assigned': 'مُسند', 'st.in_progress': 'قيد التنفيذ', 'st.replaced': 'مُستبدل',
    'case.intro': '<b>SCN-waste-market (R06).</b> حمّل ملف حالة أو أدخل نفس المدخلات يدوياً. الطريقتان تستخدمان نفس سير العمل (B1 ← B2 ← B3 ← B4 ← المواصلات T5 ← B4 ← B5) ويجب أن تعطيا نفس القرار. كل تشغيل يبدأ من نفس الحالة النظيفة وبوقت محاكاة ثابت موجود في الحالة، لذلك يمكن تشغيل الحالات بأي ترتيب. الملف التالف يُرفض قبل أن يتغير أي شيء.',
    'case.json_tab': 'ملف JSON', 'case.manual_tab': 'إدخال يدوي', 'case.load': 'تحميل', 'case.upload': 'رفع ملف ‎.json', 'case.text_ph': 'اختر ملف حالة أو الصق JSON هنا',
    'case.run_json': '▶ تشغيل حالة JSON', 'case.to_manual': 'نسخ المدخلات للنموذج اليدوي', 'case.outcome': 'النتيجة', 'case.no_run': 'شغّل حالة لرؤية القرار.',
    'case.inputs': 'المدخلات المحمّلة', 'case.inputs_note': 'ما استخدمه الخادم فعلياً', 'case.compare': 'المتوقع مقابل الفعلي',
    'case.agents': 'الوكلاء المشاركون وأفعالهم', 'case.agents_note': 'من agent_activity بنفس correlation_id لهذا التشغيل',
    'case.msgs': 'رسائل الشركاء (عبر الـ Hub)', 'case.msgs_note': 'اضغط على صف لرؤية الرسالة كاملة', 'case.running': 'جارٍ التشغيل… (الوكلاء يعملون)',
    'case.cannot_copy': 'لا يمكن النسخ: النص ليس JSON صالحاً ({err}).',
    'm.sim_time': 'وقت المحاكاة (ثابت)', 'm.horizon': 'الأفق (ساعات)', 'm.capacity': 'سعة الشاحنة (كغم)', 'm.load': 'حمولة الشاحنة الآن (كغم)',
    'm.closed': 'SEG-DEMO-01 مغلق (المواصلات T2 ترسل road.closed)', 'm.eid': 'وضع العيد (النفايات تزداد أسرع)', 'm.report': 'بلاغ من مواطن', 'm.report_text': 'نص البلاغ',
    'm.lat': 'خط العرض', 'm.lon': 'خط الطول', 'm.t5': 'كيف يرد T5 (Hub تجريبي)', 'm.t5_route': 'مسار صحيح', 'm.t5_dup': 'مسار فيه محطة مكررة', 'm.t5_unav': 'الخدمة غير متاحة',
    'm.dup': 'المحطة المكررة', 'm.first_stop': '(أول محطة)', 'm.run': '▶ تشغيل الإدخال اليدوي', 'm.download': 'تنزيل كملف JSON', 'm.use': 'استخدام', 'm.rate': 'المعدل %/س', 'm.fill': 'الامتلاء %',
    'o.ROUTE_ACCEPTED': 'تم قبول المسار', 'o.ROUTE_REJECTED': 'تم رفض المسار', 'o.ROUTE_UNAVAILABLE': 'لا يوجد مسار: الخدمة غير متاحة', 'o.NO_COLLECTION_NEEDED': 'لا حاجة للجمع', 'o.WAITING': 'بانتظار قطاع المواصلات',
    'o.no_code': 'بدون رمز خطأ', 'o.repeated': 'المحطة المكررة:', 'o.why': 'السبب', 'o.next': 'ماذا يحدث بعد ذلك', 'o.requested': 'المحطات المطلوبة (B4)', 'o.returned': 'ما أعاده T5',
    'o.no_route': 'لا يوجد مسار', 'o.load': 'حمولة الشاحنة', 'o.left': 'مؤجلة للرحلة القادمة', 'o.avoided': 'المقاطع المتجنَّبة', 'o.none': 'لا يوجد', 'o.final': 'النتيجة النهائية',
    'o.attempts': 'المحاولات', 'o.attempt': 'المحاولة {n}', 'o.retry': '(إعادة)', 'o.sim': 'وقت المحاكاة', 'o.download': 'تنزيل سجل التشغيل', 'o.manual': 'إدخال يدوي', 'o.json': 'JSON',
    'in.sim': 'وقت المحاكاة', 'in.truck': 'الشاحنة', 'in.capacity': 'السعة', 'in.load': 'الحمولة', 'in.closures': 'إغلاقات الطرق (T2)', 'in.report': 'بلاغ المواطن (B2)',
    'in.horizon': 'الأفق / وضع العيد', 'in.t5': 'رد T5 (تجريبي)', 'in.on': 'مفعّل', 'in.off': 'معطّل', 'in.priority': 'أولوية B3', 'in.not_selected': 'غير مختارة', 'in.full_in': 'تمتلئ خلال {h} ساعة',
    'cmp.match': '✔ النتيجة الفعلية تطابق النتيجة المتوقعة', 'cmp.differ': '✘ النتيجة الفعلية تختلف عن المتوقعة', 'cmp.field': 'الحقل', 'cmp.expected': 'المتوقع', 'cmp.actual': 'الفعلي',
    'cmp.manual': 'هذا الإدخال اليدوي لا يحتوي على "expected". الشارة في الأعلى تقارنه بآخر تشغيل JSON.',
    'eq.badge': 'JSON ({id}) مقابل اليدوي: المدخلات {inputs} · القرار {decision}', 'eq.same': 'متطابق', 'eq.different': 'مختلف', 'eq.same_f': 'متطابقة', 'eq.different_f': 'مختلفة', 'eq.none': 'شغّل نفس المدخلات كملف JSON ويدوياً للمقارنة.',
    'ag.none': 'لم يشارك', 'ag.flow': 'سير العمل والربط مع الشركاء', 'ag.flow_note': 'الخطوط تضيء عندما يتبادل الوكلاء البيانات', 'ag.feed': 'سجل النشاط', 'ag.all': 'كل الوكلاء',
    'ag.platform_note': 'كل خطوة ← المنصة (شبكة الوكلاء العامة) كـ agent_activity',
    'msg.dir': 'الاتجاه', 'msg.contract': 'العقد', 'msg.type': 'النوع', 'msg.partner': 'الشريك', 'msg.status': 'الحالة', 'msg.outcome': 'النتيجة', 'msg.out': '⬆ صادر', 'msg.in': '⬇ وارد', 'msg.time': 'الوقت',
    'rc.report': 'الإبلاغ عن مشكلة', 'rc.resident': 'مواطن', 'rc.report_note': 'يعالجه B2 بلاغات المواطنين. حدّد الموقع على الخريطة في الأسفل، أو اختر حاوية.',
    'rc.map_hint': 'اضغط على الخريطة مكان المشكلة، أو اضغط على حاوية. يمكنك سحب الدبوس 📍.',
    'rc.picked': '📍 تم تحديد الموقع: {lat}، {lon}. اسحب الدبوس أو اضغط مرة أخرى لتغييره.', 'dash.report_here': '📍 أبلغ عن مشكلة هنا',
    'rc.desc': 'الوصف (عربي أو إنجليزي)', 'rc.near': 'قرب الحاوية', 'rc.pick': '(اختر من الخريطة)', 'rc.lat': 'خط العرض', 'rc.lon': 'خط الطول', 'rc.photo': 'صورة (الاسم فقط، تجريبي)', 'rc.send': 'إرسال البلاغ',
    'rc.status': 'حالة الحاوية', 'rc.crew': 'جولة الطاقم', 'rc.status_note': 'يعالجه B1 مراقبة الحاويات. الدخان يفتح حادثة ويوقف الجمع حتى يراجعه قطاع الطوارئ.',
    'rc.container': 'الحاوية', 'rc.fill': 'نسبة الامتلاء:', 'rc.smoke': 'شوهد دخان / حرق', 'rc.send_status': 'إرسال الحالة', 'rc.guide': 'دليل الفرز', 'rc.ask': 'اسأل',
    'rc.services': 'الخدمات', 'rc.weights': 'الأوزان المجمّعة ← التعليم (R24)', 'rc.publish': 'نشر آخر 24 ساعة', 'rc.medical': 'النفايات الطبية (R12) · خدمة تجريبية مخصصة',
    'rc.organic': 'استلام البقايا العضوية (R28) واستلام الطاقة (R17)', 'rc.summaries': 'الملخصات المنشورة', 'rc.reports': 'البلاغات',
    'rc.none_med': 'لا يوجد بعد (شغّل SCN-medical-waste)', 'rc.none_org': 'لا يوجد بعد (شغّل SCN-organic-intake)', 'rc.none': 'لا يوجد بعد', 'rc.containers': 'حاويات', 'rc.pickup': 'استلام', 'rc.intake': 'استلام طاقة',
    'rc.r_report': 'البلاغ', 'rc.r_category': 'التصنيف', 'rc.r_reliability': 'الموثوقية', 'rc.r_state': 'الحالة', 'rc.r_review': 'المراجعة', 'rc.r_time': 'الوقت',
    'rc.report_ok': '{id}: {cat} ({type}){at} · {state}{merged}', 'rc.at': ' عند {bin}', 'rc.merged': ' ← دُمج مع {id}',
    'rc.smoke_ok': 'دخان عند {bin}: حادثة {inc}، الجمع موقوف، والبلاغ {rep} أُرسل للطوارئ (R26)',
    'rc.published': 'تم نشر {id}: {kg} كغم', 'rc.change': ' (التغير {kg} كغم، {pct}%)', 'rc.not_sent': 'لم يُرسل: {err}',
    'in.hub': 'الاتصال بالـ Hub', 'in.check': 'افحص الـ Hub الآن', 'in.outage': 'محاكاة انقطاع الـ Hub (تجريبي)', 'in.hub_note': 'الوضع والرابط والحالة والعلاقات المفعّلة لهذا القطاع.',
    'in.rels': 'العلاقات (النفايات)', 'in.rels_note': 'المرحلة 1: R06، R24 · المرحلة 2: R12، R17، R21، R26، R28. حالة الشريك تبقى "لم يُختبر" حتى الاختبار المشترك مع الفريق الحقيقي.',
    'in.log': 'سجل الرسائل (عبر الـ Hub)', 'in.log_note': 'اضغط على صف لرؤية رسالة JSON', 'in.fleet': 'إظهار مواقع الشاحنات', 'in.tasks': 'المهام', 'in.select_msg': 'اختر رسالة لرؤية محتواها.',
    'in.checking': 'جارٍ الفحص…', 'in.reachable': '🟢 الـ Hub متاح', 'in.unreachable': '🔴 الـ Hub غير متاح', 'in.mode': 'الوضع', 'in.cursor': 'المؤشر', 'in.last_error': 'آخر خطأ',
    'in.enabled': 'العلاقات المفعّلة:', 'in.enabled_note': 'أي مهمة أو حدث على R ID آخر لا يُرسل؛ المحوّل يرد محلياً بـ SERVICE_UNAVAILABLE (503).',
    'in.outage_on': 'محاكاة الانقطاع مفعّلة: الإرسال يُعاد بنفس message_id (2، 10، 30 ثانية) ثم يظهر الفشل بوضوح؛ الأحداث الفاشلة تُرسل من جديد عند عودة الـ Hub.',
    'in.outage_off': 'تم إيقاف محاكاة الانقطاع. الأحداث الفاشلة تُرسل من جديد بنفس message_id في الاستعلام القادم.',
    'rel.rid': 'R ID', 'rel.partner': 'الشريك', 'rel.phase': 'المرحلة', 'rel.contracts': 'العقود (الاتجاه)', 'rel.msgs': 'الرسائل', 'rel.mock': 'السيناريو التجريبي', 'rel.partner_test': 'اختبار الشريك',
    'rel.not_run': 'لم يُشغّل', 'rel.pass': 'نجح', 'rel.fail': 'فشل', 'rel.not_tested': 'لم يُختبر',
    'task.role': 'الدور', 'task.task': 'المهمة', 'task.with': 'مع',
    'sc.intro': 'سيناريوهات قطاع النفايات من المرجع التقني المشترك §10. في الوضع التجريبي يتم محاكاة جهة الشريك حتى نختبر جهتنا الآن. كل تشغيل يتحقق من شروط القبول لمسار النجاح ومسار الفشل.',
    'sc.flow': 'سير العمل:', 'sc.accept': 'شرط القبول:', 'sc.failure': 'مسار الفشل:', 'sc.run_ok': '▶ تشغيل النجاح', 'sc.run_fail': '▶ تشغيل الفشل',
    'sc.running': 'جارٍ التشغيل… راقب تبويب الوكلاء والخريطة.', 'sc.not_run': 'لم يُشغّل بعد.', 'sc.passed': 'ناجح', 'sc.failed': 'فاشل', 'sc.success': 'نجاح', 'sc.failure_v': 'فشل',
    'err.json': 'الملف ليس JSON صالحاً{where}. لم يتغير أي شيء؛ النتيجة السابقة باقية.', 'err.where': ' في السطر {l}، العمود {c}',
    'err.case': 'عدد المشاكل في الحالة: {n}. لم يتغير أي شيء؛ النتيجة السابقة باقية.',
  },
};

// Agent names and roles in Arabic (wire IDs never change).
const AGENT_AR = {
  B1: { name: 'مراقبة الحاويات', role: 'يستقبل قراءات امتلاء الحاويات وحوادث الحاويات المشتبه بها.' },
  B2: { name: 'بلاغات المواطنين', role: 'يتحقق من البلاغات ويحيل المناسب منها للقطاعات المعنية.' },
  B3: { name: 'التنبؤ', role: 'يتنبأ بامتلاء الحاويات ويرتّب أولوية نقاط الجمع.' },
  B4: { name: 'تخطيط المسارات', role: 'يطلب المسارات ويحافظ على قيود الشاحنة وينشر موقعها.' },
  B5: { name: 'التنسيق', role: 'ينسّق الجمع ويرسل الأوزان المجمّعة ويدير خدمتي النفايات الطبية والعضوية ويطلب استلام الطاقة.' },
};

// Scenario descriptions in Arabic (titles come from the server as title_ar).
const SCENARIO_AR = {
  'SCN-waste-market': { flow: 'B1/B2/B3 ترتّب الحاويات ← B4 يطلب مساراً متعدد المحطات؛ T1/T2 ترسلان الازدحام والإغلاقات؛ نتيجة T5 ← B4؛ B4 يتحقق من الحمولة وB5 ينسّق الطاقم.', accept: 'كل محطة مرة واحدة؛ لا مقطع مغلق؛ احترام السعة.', failure: 'T5 يعيد محطة مكررة ← B4 يرفض النتيجة ويطلب من جديد.' },
  'SCN-water-road-01': { flow: 'T2 ينشر road.closed بنسخة أعلى ← B4 يعيد تخطيط المسار النشط ← T2 ينشر road.reopened.', accept: 'نسخة الطرق تزيد؛ بديل صحيح؛ المسار القديم يُستبدل.', failure: 'حدث بنسخة طرق أقدم يتم تجاهله.' },
  'SCN-waste-learning': { flow: 'B5 ينشر وزنين متشابهين لنفس المادة إلى ED1.', accept: '55-40=15 كغم؛ 37.5%؛ رفض اختلاف المادة أو الوحدة.', failure: 'ملخص بلاستيك لا يقارن بعضوي ← لا يُرسل.' },
  'SCN-bin-smoke': { flow: 'B1 يفتح حادثة ← B2 يرسل مهمة مراجعة ← C1؛ C3 يرسل إيقاف الجمع ← B5؛ الاستئناف فقط بعد تأكيد الأمان.', accept: 'الدخان المشتبه ليس حريقاً مؤكداً؛ الجمع يبقى موقوفاً حتى المراجعة.', failure: 'رفع الإيقاف والحادثة ما زالت قائمة ← الحاوية تبقى موقوفة.' },
  'SCN-drain-report': { flow: 'B2 يرسل مهمة مراجعة البلاغ إلى W5؛ W5 يعيد التصنيف والسبب.', accept: 'مؤكد أو مرفوض حسب الدليل؛ بدون افتراض تلوث المياه.', failure: 'W5 يرفض البلاغ ← حالة البلاغ مرفوض.' },
  'SCN-medical-waste': { flow: 'H5 يرسل حدث الجاهزية ومهمة الجمع؛ B5 يتحقق من الموافقة والسعة المخصصة؛ ويعيد نتيجة جدولة تجريبية.', accept: 'بدون شاحنة عادية؛ رفض عند غياب الموافقة أو السعة.', failure: 'بدون موافقة مشغّل النفايات ← APPROVAL_REQUIRED؛ 25 كغم ← INSUFFICIENT_CAPACITY.' },
  'SCN-organic-intake': { flow: 'A5 يطلب استلام بقايا عضوية من B5؛ B5 يقبل ضمن السعة؛ B5 يطلب من E5 استلاماً تجريبياً؛ E5 يعيد الوزن المقبول.', accept: 'قبول 30 كغم ضمن 50 كغم؛ رفض المختلط/الطبي؛ بدون إنتاج طاقة.', failure: 'رفض استلام مواد مختلطة؛ رفض حمولة طبية من E5.' },
};

let LANG = 'en';
try { LANG = localStorage.getItem('waste.lang') === 'ar' ? 'ar' : 'en'; } catch { /* storage unavailable */ }

function t(key, vars = {}) {
  const s = (I18N[LANG] && I18N[LANG][key]) ?? I18N.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
}
const isAr = () => LANG === 'ar';
const stLabel = (s) => (I18N.en[`st.${s}`] ? t(`st.${s}`) : s);
const agentName = (code, fallback) => (isAr() && AGENT_AR[code] ? AGENT_AR[code].name : fallback);
const agentRole = (code, fallback) => (isAr() && AGENT_AR[code] ? AGENT_AR[code].role : fallback);

function applyStaticI18n() {
  document.documentElement.lang = LANG;
  document.documentElement.dir = isAr() ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach((el) => { if (!el.dataset.filled) el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  const btn = document.getElementById('langBtn');
  if (btn) btn.textContent = isAr() ? 'English' : 'عربي';
}

function setLang(lang) {
  LANG = lang === 'ar' ? 'ar' : 'en';
  try { localStorage.setItem('waste.lang', LANG); } catch { /* ignore */ }
  applyStaticI18n();
  document.dispatchEvent(new CustomEvent('langchange', { detail: LANG }));
}

// Arabic explanation of a case outcome, built from the structured decision (not from the English text).
function outcomeTextAr(o, which) {
  const a = (o.attempts || [])[0] || {};
  const stops = (o.requested_stop_ids || []).join('، ');
  if (which === 'reason') {
    switch (o.decision) {
      case 'ROUTE_ACCEPTED':
        return `كل محطة مطلوبة تظهر مرة واحدة فقط، والمسار يستخدم نسخة الطرق ${a.road_state_version ?? ''}${(o.avoid_segment_ids || []).length ? ` ويتجنب ${o.avoid_segment_ids.join('، ')}` : ''}، والحمولة المخططة ${o.load_kg} كغم ضمن السعة ${o.capacity_kg} كغم.`;
      case 'ROUTE_REJECTED': {
        const parts = [
          ...(o.repeated_stops || []).map((d) => `المحطة ${d.stop_id} مكررة ${d.times === 2 ? 'مرتين' : d.times <= 10 ? `${d.times} مرات` : `${d.times} مرة`}`),
          ...(a.missing_stop_ids || []).map((id) => `المحطة ${id} ناقصة`),
          ...(a.unexpected_stop_ids || []).map((id) => `المحطة ${id} لم تُطلب`),
        ];
        if (!parts.length && (a.problems || []).length) parts.push(...a.problems);
        return `تم رفض المسار ${o.route_id || ''}: ${parts.join('؛ ')}. يجب أن تظهر كل محطة مطلوبة مرة واحدة فقط، على نسخة الطرق الحالية، وضمن سعة الشاحنة (شرط القبول R06)، لذلك لا يرسل B4 الشاحنة.`;
      }
      case 'ROUTE_UNAVAILABLE':
        return {
          SERVICE_UNAVAILABLE: 'خدمة المسارات في قطاع المواصلات غير متاحة، لذلك لا يمكن طلب مسار الآن.',
          NO_ROUTE: 'لم يجد قطاع المواصلات مساراً يتجنب المقاطع المغلقة.',
          TIMEOUT: 'لم يؤكد قطاع المواصلات استلام الطلب قبل انتهاء المهلة.',
          INVALID_INPUT: 'نتيجة المسار كانت ناقصة الحقول.',
        }[o.reason_code] || `رد قطاع المواصلات برمز ${o.reason_code}.`;
      case 'NO_COLLECTION_NEEDED': return 'لا توجد حاوية ممتلئة أو ستمتلئ خلال الأفق المحدد، أو لا تتسع الشاحنة لأي محطة.';
      case 'WAITING': return 'لا يوجد رد من قطاع المواصلات بعد. المهمة ما زالت مفتوحة؛ B4 لا يرسل الشاحنة بدون مسار صحيح.';
      default: return o.reason;
    }
  }
  // next action
  switch (o.decision) {
    case 'ROUTE_ACCEPTED':
      return `B5 يعيّن الطاقم للمسار ${o.route_id}؛ الشاحنة تخرج من المستودع وتنشر موقعها (waste.fleet.position) كل ثانيتين.${(o.dropped_stops || []).length ? ` مؤجلة للرحلة القادمة بسبب السعة: ${o.dropped_stops.map((d) => d.bin_id).join('، ')}.` : ''}`;
    case 'ROUTE_REJECTED':
      return a.retry
        ? 'المسار الثاني أيضاً غير صحيح: لا تخرج أي شاحنة، وB5 يبقي الجمع معلّقاً للمشغّل.'
        : 'B4 يطلب من T5 مساراً جديداً مرة واحدة (نفس المحطات، task_id جديد). الشاحنة تبقى في المستودع حتى يصل مسار صحيح.';
    case 'ROUTE_UNAVAILABLE':
      return `لا تخرج أي شاحنة. ${stops ? `المحطات ${stops} تبقى ذات أولوية كجمع معلّق` : 'الجمع يبقى معلّقاً'}؛ B4 يطلب من قطاع المواصلات مرة أخرى عند عودة الخدمة (أو عند ضغط المشغّل "خطّط الجمع الآن").`;
    case 'NO_COLLECTION_NEEDED': return 'لا يُرسل شيء لقطاع المواصلات. B1 وB3 يستمران في مراقبة الحاويات.';
    case 'WAITING': return 'انتظر رد T5 أو افحص الاتصال بالـ Hub (تبويب الربط).';
    default: return o.next_action;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  applyStaticI18n();
  document.getElementById('langBtn').addEventListener('click', () => setLang(isAr() ? 'en' : 'ar'));
});
