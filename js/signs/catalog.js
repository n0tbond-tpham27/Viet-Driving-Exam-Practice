// Road signs for car drivers, codes/names per QCVN 41:2024/BGTVT. Pure data (node-safe).
// Entry: {code,name,nameVi,group,shape,size /*metres, width*/,meaning,trap?,values?}
const L = [];
const GROUPS = { P: 'prohibition', D: 'prohibition', W: 'warning', R: 'mandatory', I: 'info', S: 'supplementary' };
function add(code, nameVi, name, meaning, trap, extra) {
  const k = code[0];
  let shape = k === 'P' || k === 'D' || k === 'R' ? 'disc' : k === 'W' ? 'triangle' : k === 'I' ? 'square' : 'rect';
  let size = shape === 'rect' ? 0.6 : shape === 'square' ? 0.6 : 0.7;
  if (code === 'R.122') shape = 'octagon';
  if (code === 'W.208') shape = 'triangle-down';
  if (code.startsWith('W.242')) { shape = 'crossbuck'; size = 0.9; }
  if (code.startsWith('W.243')) { shape = 'rect'; size = 0.35; }
  if (code === 'P.127a') { shape = 'rect'; size = 0.6; }
  if (code.startsWith('R.403')) { shape = 'square'; size = 0.6; }
  if (code === 'I.401' || code === 'I.402') shape = 'diamond';
  if (code === 'I.407b' || code === 'I.407c') { shape = 'rect'; size = 0.9; }
  if (code === 'R.420' || code === 'R.421') { shape = 'rect'; size = 1.0; }
  if (code === 'R.411') { shape = 'rect'; size = 2.6; }
  if (code === 'S.503e') size = 0.35;
  L.push({ code, nameVi, name, group: GROUPS[k], shape, size, meaning, ...(trap ? { trap } : {}), ...extra });
}
const SPEEDS = [30, 40, 50, 60, 70, 80, 90, 100, 120];

add('P.101', 'Đường cấm', 'Road closed', 'No vehicles in either direction, except priority vehicles.', 'P.102 bans only your direction; P.101 closes the road both ways.');
add('P.102', 'Cấm đi ngược chiều', 'No entry', 'Do not enter from this end; this is the wrong way of a one-way road.', 'P.103a bans cars only. P.102 bans all vehicles, motorbikes included.');
add('P.103a', 'Cấm xe ô tô', 'No cars', 'Cars may not enter; two-wheeled motorbikes may.', 'Easy to confuse with P.102 (everyone) and P.105 (cars and motorbikes).');
add('P.103b', 'Cấm xe ô tô rẽ phải', 'No right turn for cars', 'Cars may not turn right here.', 'Motorbikes may still turn right; P.123b bans every vehicle.');
add('P.103c', 'Cấm xe ô tô rẽ trái', 'No left turn for cars', 'Cars may not turn left here.', 'Motorbikes may still turn left; P.123a bans every vehicle.');
add('P.104', 'Cấm xe máy', 'No motorcycles', 'Motorcycles may not enter; cars are not affected.');
add('P.105', 'Cấm xe ô tô và xe máy', 'No cars or motorcycles', 'Neither cars nor motorcycles may enter.');
add('P.106a', 'Cấm xe ô tô tải', 'No trucks', 'Goods trucks may not enter; passenger cars may.');
add('P.107', 'Cấm xe ô tô khách và xe ô tô tải', 'No buses or trucks', 'Passenger coaches and trucks may not enter.');
add('P.107a', 'Cấm xe ô tô khách', 'No buses', 'Passenger coaches may not enter.');
add('P.110a', 'Cấm xe đạp', 'No bicycles', 'Bicycles may not enter.');
add('P.111a', 'Cấm xe gắn máy', 'No mopeds', 'Mopeds (xe gắn máy) may not enter.', 'Xe gắn máy (moped) is not xe mô tô (motorcycle, P.104).');
add('P.112', 'Cấm người đi bộ', 'No pedestrians', 'Pedestrians may not pass.');
add('P.115', 'Hạn chế trọng tải toàn bộ xe', 'Gross weight limit', 'No vehicle whose total laden weight exceeds the figure shown.', 'P.115 is whole-vehicle weight, not load per axle.');
add('P.117', 'Hạn chế chiều cao', 'Height limit', 'No vehicle taller than the figure shown, load included.');
add('P.118', 'Hạn chế chiều ngang xe', 'Width limit', 'No vehicle wider than the figure shown, load included.');
add('P.119', 'Hạn chế chiều dài xe', 'Length limit', 'No vehicle longer than the figure shown, load included.');
add('P.121', 'Cự ly tối thiểu giữa hai xe', 'Minimum following distance', 'Keep at least the distance shown from the vehicle ahead.');
add('P.123a', 'Cấm rẽ trái', 'No left turn', 'No vehicle may turn left.', 'It does not ban U-turns; look for P.124a/c for that.');
add('P.123b', 'Cấm rẽ phải', 'No right turn', 'No vehicle may turn right.');
add('P.124a', 'Cấm quay đầu xe', 'No U-turn', 'No vehicle may make a U-turn.', 'It does not ban turning left (unlike P.124c).');
add('P.124b', 'Cấm ô tô quay đầu xe', 'No U-turn for cars', 'Cars may not make a U-turn.', 'Left turns remain allowed; motorbikes may U-turn.');
add('P.124c', 'Cấm rẽ trái và quay đầu xe', 'No left turn, no U-turn', 'No vehicle may turn left or make a U-turn.');
add('P.124d', 'Cấm rẽ phải và quay đầu xe', 'No right turn, no U-turn', 'No vehicle may turn right or make a U-turn.');
add('P.125', 'Cấm vượt', 'No overtaking', 'Motor vehicles may not overtake each other; passing two-wheeled motorbikes is allowed.', 'P.125 binds all motor vehicles; P.126 restricts only trucks from overtaking.');
add('P.126', 'Cấm xe ô tô tải vượt', 'No overtaking by trucks', 'Trucks may not overtake; your car still may.', 'Red truck = only trucks are banned from overtaking.');
add('P.127', 'Tốc độ tối đa cho phép', 'Maximum speed', 'Do not exceed this speed in km/h.', 'Red ring is a maximum; blue disc R.306 is a minimum.', { values: SPEEDS });
add('P.127a', 'Tốc độ tối đa cho phép về ban đêm', 'Night-time maximum speed', 'In a built-up area, do not exceed this speed during the night hours shown on the panel.', 'Outside those hours this sign does not set the limit.', { values: SPEEDS });
add('P.128', 'Cấm sử dụng còi', 'No horn', 'Do not sound the horn.');
add('P.129', 'Kiểm tra', 'Checkpoint', 'Stop for inspection at the checkpoint.');
add('P.130', 'Cấm dừng xe và đỗ xe', 'No stopping or parking', 'You may neither stop nor park on this side.', 'X (two slashes) = no stopping; one slash (P.131) = stopping allowed, no parking.');
add('P.131a', 'Cấm đỗ xe', 'No parking', 'No parking; brief stops to pick up or drop off are allowed.', 'One slash bans parking only; P.130 X also bans stopping.');
add('P.131b', 'Cấm đỗ xe ngày lẻ', 'No parking on odd days', 'No parking on odd-numbered dates.', 'One white bar = odd days; two bars (P.131c) = even days.');
add('P.131c', 'Cấm đỗ xe ngày chẵn', 'No parking on even days', 'No parking on even-numbered dates.', 'Two white bars = even days; one bar (P.131b) = odd days.');
add('P.132', 'Nhường đường cho xe cơ giới đi ngược chiều qua đường hẹp', 'Yield to oncoming traffic', 'On the narrow section, let oncoming motor vehicles go first.', 'Your direction is the red arrow. Blue square I.406 gives you priority.');
add('DP.133', 'Hết cấm vượt', 'End of no overtaking', 'The overtaking ban ends here.');
add('DP.134', 'Hết tốc độ tối đa cho phép', 'End of speed limit', 'The posted speed limit ends; general legal limits apply again.', 'It does not mean unlimited speed.', { values: SPEEDS });
add('DP.135', 'Hết tất cả các lệnh cấm', 'End of all prohibitions', 'All previous sign prohibitions end here.');

add('R.122', 'Dừng lại', 'Stop', 'Stop completely before the line, then proceed only when safe.', 'Slowing is not stopping: the wheels must stop.');
add('R.301a', 'Hướng đi phải theo: đi thẳng', 'Ahead only', 'You may only drive straight on.', 'Round blue is compulsory; square blue I.407a only tells you it is one-way.');
add('R.301b', 'Hướng đi phải theo: rẽ phải', 'Turn right only', 'Right only; placed after the junction, showing the way through it.', 'R.301b/c sit after the junction; R.301d/e sit before it.');
add('R.301c', 'Hướng đi phải theo: rẽ trái', 'Turn left only', 'Left only; placed after the junction, showing the way through it.', 'R.301b/c sit after the junction; R.301d/e sit before it.');
add('R.301d', 'Hướng đi phải theo: rẽ phải', 'Turn right ahead only', 'At the junction ahead you may only turn right.');
add('R.301e', 'Hướng đi phải theo: rẽ trái', 'Turn left ahead only', 'At the junction ahead you may only turn left.');
add('R.301f', 'Hướng đi phải theo: đi thẳng và rẽ phải', 'Ahead or right only', 'You may only go straight or turn right.');
add('R.302a', 'Hướng phải đi vòng chướng ngại vật sang phải', 'Keep right', 'Pass the obstacle or island on its right.', 'Arrow down-right = keep right; down-left (R.302b) = keep left.');
add('R.302b', 'Hướng phải đi vòng chướng ngại vật sang trái', 'Keep left', 'Pass the obstacle on its left.');
add('R.303', 'Nơi giao nhau chạy theo vòng xuyến', 'Roundabout', 'Go around the island anticlockwise; give way to traffic from your left.', 'Roundabout: yield left. Plain equal junction: yield right.');
add('R.304', 'Đường dành cho xe thô sơ', 'Non-motor vehicles only', 'Path for non-motorised vehicles; cars may not use it.');
add('R.305', 'Đường dành cho người đi bộ', 'Pedestrians only', 'Path for pedestrians; vehicles may not use it.');
add('R.306', 'Tốc độ tối thiểu cho phép', 'Minimum speed', 'Drive no slower than this when conditions are safe.', 'Blue = minimum; red ring P.127 = maximum.', { values: SPEEDS });
add('R.307', 'Hết hạn chế tốc độ tối thiểu', 'End of minimum speed', 'The minimum speed requirement ends.', null, { values: SPEEDS });
add('R.403a', 'Đường dành cho xe ô tô', 'Road for cars', 'Road reserved for cars.');
add('R.403b', 'Đường dành cho xe ô tô, xe máy', 'Road for cars and motorcycles', 'Road reserved for cars and motorcycles.');
add('R.411', 'Hướng đi trên mỗi làn đường phải theo', 'Lane direction control', 'Each lane must follow its arrows; choose your lane before the solid line.', 'Going straight from a turn-only lane is an offence.');
add('R.420', 'Bắt đầu khu đông dân cư', 'Built-up area begins', 'Built-up area speed limits and horn/light rules apply from here.', 'With no speed sign: 60 km/h divided/one-way, 50 km/h otherwise.');
add('R.421', 'Hết khu đông dân cư', 'Built-up area ends', 'Outside-built-up-area speed limits apply from here.');

add('W.201a', 'Chỗ ngoặt nguy hiểm vòng bên trái', 'Sharp left bend', 'Slow down: dangerous bend to the left.');
add('W.201b', 'Chỗ ngoặt nguy hiểm vòng bên phải', 'Sharp right bend', 'Slow down: dangerous bend to the right.');
add('W.202a', 'Nhiều chỗ ngoặt nguy hiểm, chỗ đầu tiên sang trái', 'Bends, first to the left', 'Series of dangerous bends, the first one left.');
add('W.202b', 'Nhiều chỗ ngoặt nguy hiểm, chỗ đầu tiên sang phải', 'Bends, first to the right', 'Series of dangerous bends, the first one right.');
add('W.203a', 'Đường bị thu hẹp cả hai bên', 'Road narrows both sides', 'The road narrows on both sides.');
add('W.203b', 'Đường bị thu hẹp bên trái', 'Road narrows on the left', 'The left side of the road closes in.');
add('W.203c', 'Đường bị thu hẹp bên phải', 'Road narrows on the right', 'The right side of the road closes in.');
add('W.204', 'Đường hai chiều', 'Two-way traffic', 'Traffic runs both ways ahead; keep right.', 'Often marks the end of a one-way or divided section.');
add('W.205a', 'Đường giao nhau cùng cấp', 'Equal crossroads', 'Equal-priority crossroads: give way to vehicles from your right.', 'Equal junction: yield right. Roundabout: yield left.');
add('W.206', 'Giao nhau chạy theo vòng xuyến', 'Roundabout ahead', 'Roundabout ahead: give way to traffic from your left.');
add('W.207a', 'Giao nhau với đường không ưu tiên', 'Side roads both sides', 'You are on the priority road; minor roads join from both sides.', 'Thick arrow = your road has priority; still watch for side traffic.');
add('W.207b', 'Giao nhau với đường không ưu tiên', 'Side road on the right', 'You have priority; a minor road joins from the right.');
add('W.207c', 'Giao nhau với đường không ưu tiên', 'Side road on the left', 'You have priority; a minor road joins from the left.');
add('W.208', 'Giao nhau với đường ưu tiên', 'Give way', 'Give way to all traffic on the priority road ahead.', 'Point-down triangle = YOU yield. W.207 = others yield.');
add('W.209', 'Giao nhau có tín hiệu đèn', 'Traffic lights ahead', 'Signal-controlled junction ahead.');
add('W.210', 'Giao nhau với đường sắt có rào chắn', 'Level crossing with barriers', 'Railway crossing with gates ahead.', 'Fence = barriers; locomotive (W.211a) = no barriers.');
add('W.211a', 'Giao nhau với đường sắt không có rào chắn', 'Level crossing without barriers', 'Railway crossing with no gates: slow, look both ways.');
add('W.211b', 'Giao nhau với đường tàu điện', 'Tram crossing', 'Road crosses tram tracks ahead.');
add('W.215a', 'Kè, vực sâu phía trước', 'Embankment or drop ahead', 'Unprotected drop or river bank ahead.');
add('W.219', 'Dốc xuống nguy hiểm', 'Steep descent', 'Steep downhill: select a low gear.');
add('W.220', 'Dốc lên nguy hiểm', 'Steep ascent', 'Steep uphill ahead.');
add('W.221a', 'Đường không bằng phẳng', 'Uneven road', 'Bumpy surface ahead.');
add('W.221b', 'Đường có gờ giảm tốc', 'Speed hump', 'Hump ahead: slow before it.');
add('W.222a', 'Đường trơn', 'Slippery road', 'Surface may be slippery: slow, steer gently.');
add('W.224', 'Đường người đi bộ cắt ngang', 'Pedestrian crossing ahead', 'Slow and be ready to yield to people crossing.', 'W.224 warns ahead; blue square I.423 marks the crossing itself.');
add('W.225', 'Trẻ em', 'Children', 'Children likely, e.g. near a school: slow down.');
add('W.226', 'Đường người đi xe đạp cắt ngang', 'Cyclists crossing', 'Bicycles may cross here.');
add('W.227', 'Công trường', 'Roadworks', 'Road works ahead.');
add('W.230', 'Gia súc', 'Cattle', 'Farm animals may be on the road.');
add('W.231', 'Thú rừng vượt qua đường', 'Wild animals', 'Wild animals may cross.');
add('W.233', 'Nguy hiểm khác', 'Other danger', 'Hazard not covered by another sign: proceed with care.');
add('W.234', 'Giao nhau với đường hai chiều', 'Junction with two-way road', 'The road you are about to meet carries traffic both ways.');
add('W.235', 'Đường đôi', 'Dual carriageway begins', 'A central divider starts ahead.');
add('W.240', 'Đường hầm', 'Tunnel', 'Tunnel ahead: lights on.');
add('W.242a', 'Nơi đường sắt giao vuông góc với đường bộ', 'Railway crossbuck (single track)', 'One railway track crosses at right angles here; stop for trains.');
add('W.242b', 'Nơi đường sắt giao vuông góc với đường bộ', 'Railway crossbuck (multiple tracks)', 'More than one track crosses here.');
add('W.243a', 'Nơi đường sắt giao không vuông góc: cách 50 m', 'Railway countdown, 1 stripe', 'Last marker, about 50 m before a skewed level crossing with no gates.', 'Fewer stripes = closer to the track.');
add('W.243b', 'Nơi đường sắt giao không vuông góc: cách 100 m', 'Railway countdown, 2 stripes', 'Middle marker, about 100 m before the crossing.');
add('W.243c', 'Nơi đường sắt giao không vuông góc: cách 150 m', 'Railway countdown, 3 stripes', 'First marker, about 150 m before the crossing.');
add('W.245a', 'Đi chậm', 'Go slow', 'Reduce speed.');
add('W.246a', 'Chú ý chướng ngại vật: vòng tránh hai bên', 'Obstacle: pass either side', 'Obstacle ahead; pass on the left or right.');
add('W.247', 'Chú ý xe đỗ', 'Parked vehicle ahead', 'A vehicle is stopped in the road ahead.');

add('I.401', 'Bắt đầu đường ưu tiên', 'Priority road', 'Your road has priority from here.');
add('I.402', 'Hết đoạn đường ưu tiên', 'End of priority road', 'Your road no longer has priority.');
add('I.405a', 'Đường cụt (bên phải)', 'Dead end to the right', 'The side road on the right has no exit.');
add('I.405b', 'Đường cụt (bên trái)', 'Dead end to the left', 'The side road on the left has no exit.');
add('I.405c', 'Đường cụt (phía trước)', 'Dead end ahead', 'The road ahead has no exit.');
add('I.407a', 'Đường một chiều', 'One-way road', 'One-way street: traffic flows the way you are facing.', 'Square = information; round blue R.301a is a command.');
add('I.407b', 'Đường một chiều (rẽ phải)', 'One-way to the right', 'The crossing road is one-way towards the right.');
add('I.407c', 'Đường một chiều (rẽ trái)', 'One-way to the left', 'The crossing road is one-way towards the left.');
add('I.408', 'Nơi đỗ xe', 'Parking', 'Parking permitted here.');
add('I.409', 'Chỗ quay xe', 'U-turn point', 'Place where you may turn back.');
add('I.423a', 'Vị trí người đi bộ sang ngang', 'Pedestrian crossing', 'Crossing here: slow and yield to pedestrians.');
add('I.425', 'Bệnh viện', 'Hospital', 'Hospital nearby: drive quietly and carefully.');
add('I.427a', 'Trạm sửa chữa', 'Repair station', 'Vehicle repair nearby.');
add('I.428', 'Trạm xăng dầu', 'Fuel station', 'Fuel nearby.');
add('I.434a', 'Bến xe buýt', 'Bus stop', 'Bus stop: do not stop or park your car here.');
add('I.436', 'Trạm cảnh sát giao thông', 'Traffic police station', 'Traffic police post ahead.');

add('S.501', 'Phạm vi tác dụng của biển', 'Length of effect', 'The sign above applies for this distance.', 'S.501 = how far it lasts; S.502 = how far away it starts.');
add('S.502', 'Khoảng cách đến đối tượng báo hiệu', 'Distance to the hazard', 'What the sign above announces is this far ahead.');
add('S.503b', 'Hướng tác dụng của biển (trái và phải)', 'Applies left and right', 'The sign above applies across the road, to both sides.');
add('S.503e', 'Hướng tác dụng của biển (trước và sau)', 'Applies before and after', 'Parking ban above continues both behind and ahead of this point.');
add('S.508a', 'Thời gian', 'Time window', 'The sign above applies only during these hours.');

export const LIST = L;
export const CATALOG = Object.fromEntries(L.map(e => [e.code, e]));
export const getSign = (code) => CATALOG[code] || null;
export default CATALOG;
