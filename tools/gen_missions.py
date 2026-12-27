#!/usr/bin/env python3
"""Writes data/missions.json. Courses are feature queries resolved on the loaded map (js/missions/course.js)."""
import json, os
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data/missions.json')
NVL = '^Nguyễn Văn Linh$'
M = []


def C(id, want, **k): return dict(id=id, want=want, **k)


def Q(q, vi, opts, ans, why, sign=None):
    d = dict(type='quiz', q=q, qVi=vi, options=opts, answer=ans, why=why)
    if sign: d['sign'] = sign
    return d


def go(at, text, vi='', **k): return dict(type='go', at=at, text=text, textVi=vi, **k)
def park(at='end', text='Park at the kerb by the marker', vi='Đỗ xe sát lề phải', **k): return dict(type='park', at=at, text=text, textVi=vi, **k)
def chk(items, text, vi=''): return dict(type='check', items=items, text=text, textVi=vi)
def speed(a, b, hold, text, vi): return dict(type='speed', min=a, max=b, hold=hold, text=text, textVi=vi)
def ev(at, dist, call, **args): return dict(at=at, dist=dist, call=call, args=args)


def m(id, ch, title, vi, brief, teaches, course, steps, events=(), start=None, length=800, density=.4, chaos=.2, env=None, focus=(), fail=('collision',), map='d7', **k):
    assert len(brief.split()) <= 60, id
    M.append(dict(id=id, chapter=ch, title=title, titleVi=vi, map=map, env=env or {'time': 'day', 'weather': 'clear'}, density=density, chaos=chaos, brief=brief, teaches=list(teaches),
                  start=start or {}, length=length, course=course, steps=steps, events=list(events), focus=list(focus), fail=list(fail), **k))


END = C('end', 'spot', min=60)
BIG = ['secondary', 'tertiary', 'primary']
chapters = [
    (1, 'Controls and car basics', 'Làm quen với xe'), (2, 'Signs and lanes', 'Biển báo và làn đường'), (3, 'Junctions and priority', 'Nơi giao nhau và quyền ưu tiên'),
    (4, 'Living with motorbikes', 'Sống chung với xe máy'), (5, 'Hazards', 'Tình huống nguy hiểm'), (6, 'Nguyễn Văn Linh and fast roads', 'Đường tốc độ cao'),
    (7, 'Parking and U-turns', 'Dừng, đỗ và quay đầu'), (8, 'Mock road test', 'Thi thử đường trường')]

# ---------------------------------------------------------------- 1
m('c1_cockpit', 1, 'Before you touch the pedals', 'Kiểm tra trước khi đi',
  'Empty yard, no witnesses. Seat belt, engine, lights, handbrake, then roll forward, stop properly and reverse a little. The examiner starts watching here, not at the first corner.',
  ['law:no_seatbelt', 'law:no_lights'], [], [
      chk(['belt'], 'Fasten your seat belt', 'Thắt dây an toàn'),
      chk(['look_left', 'look_right'], 'Check both side mirrors: look left, look right', 'Quan sát gương hai bên'),
      chk(['engine'], 'Start the engine: foot on the brake, P or clutch down', 'Nổ máy'),
      chk(['lowbeam'], 'Switch on low beam', 'Bật đèn chiếu gần'),
      chk(['left'], 'Left indicator on: you are pulling out', 'Bật xi nhan trái'),
      chk(['drive', 'handbrake_off'], 'Select D (or first gear) and release the handbrake', 'Vào số, nhả phanh tay'),
      speed(8, 22, 4, 'Roll forward at 10 to 20 km/h', 'Đi chậm 10 đến 20 km/h'),
      chk(['stopped'], 'Brake gently to a full stop', 'Phanh êm, dừng hẳn'),
      dict(type='reverse', dist=5, text='Look back, then reverse 5 metres', textVi='Quan sát phía sau, lùi 5 mét'),
      chk(['stopped', 'handbrake_on', 'neutral'], 'Stop, handbrake on, P or neutral', 'Dừng, kéo phanh tay, về P hoặc N'),
      Q('You stop at the kerb and take your feet off the pedals. What must be on?', 'Dừng xe sát lề, rời chân khỏi bàn đạp. Phải làm gì?', ['Handbrake', 'High beam', 'Horn'], 0, 'Set the handbrake whenever the car is meant to stay where it is.')],
  map='yard', cold=True, density=0, chaos=0)

m('c1_firststreet', 1, 'First street', 'Con phố đầu tiên',
  'A quiet residential street. Pull out from the kerb with the left indicator, take one right turn, then park against the right kerb. The speed limit applies even with nobody looking.',
  ['law:turn_no_signal', 'law:illegal_park'], [C('r', 'right', min=120, max=700), END], [
      chk(['belt', 'engine'], 'Belt on, engine on', 'Thắt dây, nổ máy'),
      chk(['look_left', 'left'], 'Look left and signal left before pulling out', 'Quan sát, bật xi nhan trái'),
      go('r', 'Follow the ribbon and turn right. Signal 3 s before', 'Xi nhan phải, rẽ phải'), park()],
  start={'cls': 'residential'}, length=450, density=.15, chaos=0, focus=['turn_no_signal'])

m('c1_mirror', 1, 'Mirror, signal, look', 'Gương, xi nhan, quan sát',
  'Two lefts and a right. Before each one: mirror, indicator for about three seconds, a look over the shoulder. In that order. The scooter you missed is always in the blind spot.',
  ['law:turn_no_signal', 'law:lane_change_no_signal'], [C('a', 'left', min=90, max=700), C('b', 'right', min=60, max=600), C('c', 'left', min=60, max=700), END], [
      go('a', 'Left turn: mirror, signal, shoulder check', 'Rẽ trái: gương, xi nhan, liếc vai'),
      go('b', 'Right turn: right mirror for bikes, signal', 'Rẽ phải: coi chừng xe máy bên phải'),
      Q('How long before turning should the indicator be on?', 'Bật xi nhan trước khi rẽ khoảng bao lâu?', ['As the wheel turns', 'About 3 seconds before', 'Only if a police officer is present'], 1, 'The signal is a warning, not a commentary. Give others time to react.'),
      go('c', 'Left again, same routine', 'Rẽ trái lần nữa'), park()],
  start={'cls': ['residential', 'tertiary']}, length=700, density=.25, chaos=.05, focus=['turn_no_signal', 'lane_change_no_signal'])

# ---------------------------------------------------------------- 2
m('c2_round', 2, 'The round red ones', 'Biển báo cấm',
  'A red ring means no. Drive past no-parking and no-stopping signs, tell them apart, then park somewhere that is actually legal.',
  ['P.130', 'P.131a', 'P.102', 'law:illegal_stop', 'law:illegal_park'], [C('a', 'sign', code=r'^P\.131', min=60), C('b', 'sign', code=r'^P\.130', min=60), END], [
      go('a', 'Drive until you pass a no-parking sign', 'Đi qua biển cấm đỗ xe'),
      Q('One red diagonal on blue. What may you still do here?', 'Biển P.131a: bạn vẫn được làm gì?', ['Park for 10 minutes', 'Stop briefly to drop someone off', 'Nothing at all'], 1, 'P.131a bans parking (đỗ), not a short stop (dừng).', 'P.131a'),
      go('b', 'Now find a no-stopping sign', 'Đi qua biển cấm dừng và đỗ xe'),
      Q('Two crossed red bars on blue. This means:', 'Biển P.130 nghĩa là gì?', ['No stopping and no parking', 'No entry', 'No overtaking'], 0, 'P.130 bans both.', 'P.130'),
      Q('Red disc with a white horizontal bar:', 'Biển tròn đỏ, vạch trắng ngang:', ['Road closed to trucks', 'No entry in this direction', 'End of restrictions'], 1, 'P.102: no entry. Driving in anyway is one of the most expensive mistakes on the list.', 'P.102'),
      park(text='Park somewhere legal, by the marker')],
  length=950, density=.35, focus=['illegal_stop', 'illegal_park', 'no_entry'], fail=['collision', 'no_entry'])

m('c2_limits', 2, 'Whatever the sign says', 'Đúng tốc độ',
  'In town the default is 60 on divided roads or one-way roads with two or more lanes, and 50 elsewhere. Signs beat defaults. Five over already costs money, so aim under, not at.',
  ['P.127', 'law:speeding_5_10', 'law:speeding_10_20'], [C('a', 'road', speed=[60, 60], len=120, at=40, min=40), C('b', 'road', speed=[50, 50], len=70, at=20, min=300), END], [
      go('a', 'Get onto a 60 km/h road', 'Ra đường giới hạn 60'), speed(45, 60, 8, 'Hold 45 to 60 km/h for 8 seconds', 'Giữ 45 đến 60 km/h'),
      Q('Undivided two-way road in a built-up area, no signs. Limit for cars?', 'Đường hai chiều không có dải phân cách trong khu dân cư, tối đa bao nhiêu?', ['50 km/h', '60 km/h', '80 km/h'], 0, 'Built-up area: 60 with a median or on one-way roads with 2+ lanes, otherwise 50.', 'P.127'),
      go('b', 'Drop to 50 before the smaller road', 'Giảm xuống 50'), park()],
  start={'cls': BIG, 'speed': [50, 60]}, length=1100, density=.3, focus=['speeding_5_10', 'speeding_10_20', 'speeding_20_35', 'speeding_35'])

m('c2_lanes', 2, 'Pick a lane', 'Đi đúng làn đường',
  'A wide road with several lanes. Change lanes with a proper signal, then obey the arrows: the left turn belongs to the left lane. A solid white line means you are too late.',
  ['R.411', 'law:lane_change_no_signal', 'law:wrong_lane', 'law:solid_line'], [C('x', 'left', control='signal', fromLanes=2, min=400, max=2600), END], [
      dict(type='lanes', count=2, text='Make 2 lane changes, one at a time, signalling each', textVi='Chuyển làn 2 lần, mỗi lần có xi nhan'),
      Q('A solid white line starts between your lane and the next. You may:', 'Vạch liền màu trắng giữa hai làn. Bạn được phép:', ['Cross it if you signal', 'Stay in your lane', 'Cross it below 30 km/h'], 1, 'Solid means stay. Choose the lane while the line is still dashed.', 'R.411'),
      go('x', 'Move to the left lane early and turn left at the lights', 'Vào làn trái, rẽ trái'), park()],
  start={'lanes': 2, 'speed': [50, 80]}, length=1300, density=.35, focus=['lane_change_no_signal', 'wrong_lane', 'solid_line'])

# ---------------------------------------------------------------- 3
m('c3_lights', 3, 'Red means red', 'Chấp hành đèn tín hiệu',
  'Traffic lights, timed to test you. Stop behind the line on red. Yellow means stop too, unless you are already past it. Your bumper counts, not your intentions.',
  ['W.209', 'law:red_light', 'law:yellow_light', 'law:stop_line'], [C('a', 'through', control='signal', min=140), C('b', 'left', control='signal', min=60), C('c', 'junction', control='signal', min=60), END], [
      go('a', 'Stop behind the line, then cross on green', 'Dừng trước vạch, đi khi đèn xanh'),
      Q('Yellow comes on and you can still stop before the line. You must:', 'Đèn vàng bật, bạn vẫn dừng kịp trước vạch. Bạn phải:', ['Speed up', 'Stop before the line', 'Sound the horn'], 1, 'Yellow is a stop signal unless you are already past the line.'),
      go('b', 'Left turn at the lights. Give way to oncoming traffic', 'Rẽ trái, nhường xe ngược chiều'), go('c', 'One more set of lights', 'Thêm một ngã tư có đèn'), park()],
  events=[ev('a', 95, 'light', color='red', secs=9), ev('c', 75, 'light', color='yellow')], length=1100, focus=['red_light', 'yellow_light', 'stop_line'], fail=['collision', 'red_light'])

m('c3_right', 3, 'From your right', 'Nhường đường bên phải',
  'Small junctions with no lights and no priority signs. The vehicle from your right goes first. It will not always use that right politely, so slow down and look.',
  ['W.205', 'law:no_yield_right'], [C('a', 'junction', control='equal', yields=True, min=80), C('b', 'left', control='equal', yields=True, min=50), C('c', 'junction', control='equal', yields=True, min=50), END], [
      go('a', 'Slow down, look right, give way, go', 'Giảm tốc, nhìn phải, nhường đường'),
      Q('Unmarked crossroads. A car comes from your right, a scooter from your left. Who goes first?', 'Ngã tư đồng cấp: ô tô bên phải, xe máy bên trái. Ai đi trước?', ['You', 'The car on your right', 'The scooter on your left'], 1, 'You yield to the right. The scooter on your left yields to you, at least in theory.', 'W.205'),
      go('b', 'Left turn: right first, then oncoming', 'Rẽ trái: nhường bên phải và xe ngược chiều'), go('c', 'One more unmarked junction', 'Thêm một ngã tư đồng cấp'), park()],
  start={'cls': 'residential'}, length=700, density=.5, chaos=.15, focus=['no_yield_right'])

m('c3_main', 3, 'Main road first', 'Nhường đường chính',
  'You are coming out of a side street. The big road owes you nothing. Slow, stop if needed, wait for a real gap, then merge without making anyone brake.',
  ['W.208', 'law:no_yield_priority'], [C('a', 'right', minor=True, cls=BIG + ['trunk'], min=70), C('b', 'right', min=80), C('c', 'left', minor=True, min=60), END], [
      go('a', 'Give way, then turn right onto the main road', 'Nhường đường, rẽ phải ra đường chính'),
      Q('Upside-down triangle, red border, empty inside:', 'Biển tam giác ngược viền đỏ:', ['You have priority', 'Give way to the priority road', 'Road narrows'], 1, 'W.208: you are about to meet a priority road. Give way.', 'W.208'),
      go('b', 'Turn right off the main road', 'Rẽ phải khỏi đường chính'), go('c', 'Side road again, this time left. Both directions matter', 'Rẽ trái ra đường chính, quan sát hai phía'), park()],
  start={'cls': 'residential'}, length=900, density=.5, chaos=.15, focus=['no_yield_priority'])

m('c3_round', 3, 'Round we go', 'Vòng xuyến',
  'Give way to traffic already circulating from your left, go round the island, and signal right before your exit. Nobody has ever finished one faster by honking.',
  ['R.303', 'law:no_yield_roundabout'], [C('a', 'roundabout', min=80), C('b', 'roundabout', min=60, optional=True), END], [
      Q('Entering a roundabout, you give way to vehicles:', 'Vào vòng xuyến, bạn nhường xe đi từ phía nào?', ['From the left', 'From the right', 'Behind you'], 0, 'At roundabouts it is the left. At unmarked junctions it is the right. The exam loves this swap.', 'R.303'),
      go('a', 'Give way to the left, go round, signal right to exit', 'Nhường xe bên trái, xi nhan phải khi ra'), go('b', 'And another one', 'Thêm một vòng xuyến'), park()],
  length=900, density=.45, focus=['no_yield_roundabout'], altMap='hx')

# ---------------------------------------------------------------- 4
m('c4_blind', 4, 'The mirror is full of scooters', 'Điểm mù',
  'Right turns across a stream of motorbikes. They will be on your right, in your blind spot, and entirely sure of themselves. Mirror, signal early, turn slowly, let them clear.',
  ['law:turn_no_signal'], [C('a', 'right', min=120), C('b', 'right', min=80), C('c', 'right', min=80), END], [
      go('a', 'Right turn: check the right mirror twice', 'Rẽ phải: nhìn gương phải hai lần'), go('b', 'Again, bikes on the inside', 'Rẽ phải lần nữa'),
      Q('Turning right, a scooter is beside your rear door going straight on. You:', 'Bạn rẽ phải, xe máy đi thẳng ngay cạnh cửa sau. Bạn:', ['Turn, it will stop', 'Wait and let it pass', 'Honk and turn'], 1, 'Turn only when you endanger and hinder nobody. You weigh over a tonne; they are wearing flip-flops.'),
      go('c', 'Last one. Smooth and slow', 'Lần cuối, thật chậm'), park()],
  events=[ev('a', 60, 'cutIn', side='right'), ev('c', 55, 'cutIn', side='right')], start={'cls': BIG}, length=900, density=.75, chaos=.35, focus=['no_yield_right', 'turn_no_signal'])

m('c4_swarm', 4, 'Swarm', 'Giữa dòng xe máy',
  'Rush hour. Hold your line, keep a steady speed, leave a gap in front and accept that it will be filled immediately. Predictable beats polite, and both beat fast.',
  ['law:tailgating', 'law:lane_change_no_signal'], [C('a', 'through', control='signal', min=200), C('b', 'junction', control='signal', min=150), END], [
      go('a', 'Hold your lane through the rush', 'Giữ làn, đi đều'), go('b', 'Keep a gap. Rebuild it when someone takes it', 'Giữ khoảng cách'), park()],
  events=[dict(every=28, call='cutIn', args={'side': 'right'}), ev('b', 140, 'brakeAhead', ahead=22, time=3)], start={'cls': BIG}, length=1100, density=1, chaos=.6, focus=['tailgating'], altMap='d1')

m('c4_doors', 4, 'The door zone', 'Coi chừng mở cửa xe',
  'Parked cars, impatient drivers and doors that open without warning. Pass with about a metre to spare or pass slowly. Ideally both. Someone will also reverse out without looking.',
  ['law:collision'], [C('a', 'road', min=220, len=60), C('b', 'road', min=220, len=60), END], [
      go('a', 'Pass the parked cars with a metre of space', 'Cách xe đỗ khoảng một mét'), go('b', 'Expect somebody to reverse out', 'Coi chừng xe lùi ra'),
      Q('Before opening your own door on the street side you must:', 'Trước khi mở cửa xe phía lòng đường, bạn phải:', ['Check behind for traffic', 'Switch on hazards, then open quickly', 'Honk twice'], 0, 'Look back first, ideally opening with the far hand so your body turns.'), park()],
  events=[ev('a', 150, 'carDoor', ahead=38), ev('b', 120, 'reverseOut', ahead=34)], start={'cls': ['residential', 'tertiary']}, length=750, density=.45, chaos=.3)

# ---------------------------------------------------------------- 5
m('c5_zebra', 5, 'Zebra etiquette', 'Vạch đi bộ',
  'Pedestrians on a crossing go first, including slow ones, brave ones and ones on the phone. Slow down before every zebra and stop short of the paint when someone is on it.',
  ['W.224', 'law:no_yield_ped'], [C('a', 'zebra', min=140), C('b', 'zebra', min=120), END], [
      go('a', 'Approach the crossing ready to stop', 'Giảm tốc trước vạch đi bộ'),
      Q('Someone steps onto the zebra. You are 25 m away at 40 km/h. You:', 'Người đi bộ bước xuống vạch, bạn cách 25 m. Bạn:', ['Flash and continue', 'Slow down and stop before the crossing', 'Swerve behind them'], 1, 'Slow down and give way at a pedestrian crossing.', 'W.224'),
      go('b', 'Another crossing, another pedestrian', 'Nhường đường cho người đi bộ'), park()],
  events=[ev('a', 42, 'pedDart', speed=1.4, toAnchor=True), ev('b', 42, 'pedDart', speed=1.3, side='left', toAnchor=True)], length=700, density=.35, focus=['no_yield_ped'], fail=['collision', 'no_yield_ped'])

m('c5_school', 5, 'Small humans', 'Khu vực trường học',
  'School zone. Children treat the road as an extension of the playground. Come down to about 30, cover the brake, and expect a small person from behind something parked.',
  ['W.225', 'law:no_yield_ped', 'law:collision'], [C('a', 'sign', code=r'^W\.225', min=100), C('b', 'road', min=70, len=25, at=15), END], [
      go('a', 'Find the children warning sign and slow to 30', 'Giảm tốc khi thấy biển trẻ em'),
      Q('Triangle with two children means:', 'Biển tam giác hình trẻ em:', ['Children often cross here: slow down', 'Playground parking', 'No children allowed'], 0, 'W.225 warns of children. Slow down before you see one.', 'W.225'),
      go('b', 'Cover the brake', 'Rà chân phanh'), park()], events=[ev('b', 48, 'pedDart', ahead=24, speed=2.4)], length=600, density=.35)

m('c5_siren', 5, 'Siren', 'Nhường đường xe cứu thương',
  'An ambulance is coming up behind. Slow down, move right, let it through. A siren behind you does not switch off the red light in front, so make space instead of panic.',
  ['law:no_yield_emergency'], [C('a', 'road', min=420, len=80), C('b', 'junction', control='signal', min=250, optional=True), END], [
      go('a', 'Drive on. When you hear the siren, move right and slow', 'Nghe còi hụ: tấp phải, giảm tốc'),
      Q('Which of these comes first in the legal order of priority vehicles?', 'Xe nào đứng đầu thứ tự xe ưu tiên?', ['Ambulance', 'Fire truck', 'Funeral convoy'], 1, 'Fire trucks lead the list. Funeral convoys close it.'), go('b', 'Again, with worse timing', 'Lần nữa'), park()],
  events=[ev('a', 330, 'ambulance', behind=90, speed=15), ev('b', 200, 'ambulance', behind=90, speed=15)], start={'cls': BIG}, length=1100, chaos=.15, focus=['no_yield_emergency'])

m('c5_bus', 5, 'Bus stop ballet', 'Xe buýt ra vào trạm',
  'Buses pull out when they feel ready. Drivers ahead brake for reasons known only to them. Keep the gap, read the indicators and never pass blind at a bus stop.',
  ['I.434a', 'law:tailgating', 'law:illegal_stop'], [C('a', 'road', min=260, len=90), C('b', 'road', min=260, len=60), END], [
      go('a', 'A bus is about to leave its stop. Let it', 'Nhường xe buýt rời trạm'),
      Q('May you stop at a bus stop to pick up a friend?', 'Được dừng ở trạm xe buýt để đón bạn không?', ['Yes, under 3 minutes', 'No', 'Only with hazards on'], 1, 'Bus stops are on the no-stopping list. Hazard lights are not a permit.', 'I.434a'),
      go('b', 'Keep a proper gap behind the car ahead', 'Giữ khoảng cách'), park()],
  events=[ev('a', 170, 'busPull', ahead=46), ev('b', 170, 'brakeAhead', ahead=24, time=4)], start={'cls': BIG}, length=950, density=.45)

m('c5_rain', 5, 'Four o\u2019clock rain', 'Mưa chiều',
  'Every afternoon, on schedule. Low beam and wipers on, longer gaps, gentler inputs. The painted lines are the slippery bit, and everyone on two wheels is now wearing a poncho.',
  ['law:no_lights', 'law:tailgating'], [C('a', 'road', min=250, len=80), C('b', 'junction', control='signal', min=150, optional=True), END], [
      chk(['lowbeam', 'wipers'], 'Low beam and wipers on', 'Bật đèn chiếu gần và gạt mưa'), go('a', 'Leave a bigger gap than feels necessary', 'Giữ khoảng cách xa hơn'),
      Q('In rain, your following distance should be:', 'Trời mưa, khoảng cách an toàn phải:', ['The same', 'Longer', 'Shorter, to see their lights'], 1, 'The minimum gaps assume a dry road. Wet means more.'), go('b', 'Brake early and in a straight line', 'Phanh sớm, phanh thẳng'), park()],
  events=[ev('a', 140, 'brakeAhead', ahead=28, time=3)], start={'cls': BIG}, length=950, density=.45, env={'time': 'day', 'weather': 'rain'}, focus=['no_lights', 'tailgating'])

m('c5_night', 5, 'After dark', 'Lái xe ban đêm',
  'Lights on from 18:00 to 06:00. Low beam in lit streets, no horn from 22:00 to 05:00 in town. Some riders have no lights, and one of them is coming the wrong way.',
  ['law:no_lights', 'law:high_beam_urban', 'law:horn_night'], [C('a', 'road', min=280, len=60), C('b', 'junction', min=150), END], [
      chk(['lowbeam'], 'Low beam on before moving', 'Bật đèn chiếu gần'), go('a', 'Stay on low beam in lit streets', 'Dùng đèn chiếu gần trong phố'),
      Q('23:00 in a residential street. Which of these is banned?', '23 giờ trong khu dân cư, điều nào bị cấm?', ['Sounding the horn', 'Low beam', 'Indicators'], 0, 'No horn in populated areas from 22:00 to 05:00.'), go('b', 'Look for the ones without lights', 'Chú ý xe không đèn'), park()],
  events=[ev('a', 150, 'wrongWay', ahead=85), ev('b', 60, 'pedDart', ahead=30, speed=1.6)], length=850, density=.3, env={'time': 'night', 'weather': 'clear'}, focus=['no_lights', 'high_beam_urban', 'horn_night'])

# ---------------------------------------------------------------- 6
m('c6_nvl', 6, 'Nguyễn Văn Linh', 'Đường Nguyễn Văn Linh',
  'The fast one: 80 where posted, trucks everywhere. Faster means longer gaps. Keep right unless overtaking, overtake on the left, and let the impatient ones go.',
  ['P.127', 'law:tailgating', 'law:overtake_right', 'law:speeding_10_20'], [C('a', 'road', road=NVL, speed=[80, 80], len=60, min=60), C('b', 'road', road=NVL, speed=[80, 80], len=60, min=700, max=3500), C('x', 'right', **{'from': NVL}, min=60, max=2600), END], [
      go('a', 'Build up to the traffic speed', 'Tăng tốc theo dòng xe'), speed(60, 80, 10, 'Hold 60 to 80 km/h for 10 seconds', 'Giữ 60 đến 80 km/h'),
      Q('As your speed goes from 60 to 80 km/h, the minimum gap:', 'Tốc độ tăng từ 60 lên 80 km/h, khoảng cách tối thiểu:', ['Stays the same', 'Gets longer', 'Gets shorter'], 1, 'The faster you go, the longer the gap: roughly 35 m at 60 and 55 m by 80.', 'P.127'),
      dict(type='lanes', count=2, text='Two signalled lane changes at speed', textVi='Chuyển làn 2 lần'), go('b', 'Stay with the flow, keep the gap', 'Giữ khoảng cách'), go('x', 'Signal early and leave to the right', 'Xi nhan sớm, rẽ phải ra khỏi đường'), park()],
  start={'road': NVL, 'speed': [60, 80]}, length=1700, focus=['tailgating', 'overtake_right', 'speeding_10_20', 'speeding_20_35'])

m('c6_merge', 6, 'Merge, exit, never stop', 'Nhập làn và ra khỏi đường nhanh',
  'Join a fast road from a side street, match its speed, then leave it cleanly. The same routine works on the expressway, where stopping or reversing is among the costliest mistakes.',
  ['law:no_yield_priority', 'law:expressway_stop', 'law:hard_shoulder', 'law:too_slow'], [C('a', 'right', road=NVL, min=70, max=2500), C('b', 'road', road=NVL, min=350, len=50, max=3000), C('x', 'right', **{'from': NVL}, min=60, max=2600), END], [
      go('a', 'Give way, then join in the right lane', 'Nhường đường, nhập làn phải'), speed(45, 80, 6, 'Match the flow, 45 km/h or more, within the limit', 'Đi theo tốc độ dòng xe'),
      Q('Your car fails on an expressway. First:', 'Xe hỏng trên cao tốc. Trước tiên:', ['Stop in your lane, hazards on', 'Get into the emergency lane, hazards on', 'Reverse to the last exit'], 1, 'Emergency lane with hazards. If you cannot get there: hazards, a warning 150 m behind, and report it. Never reverse.'),
      go('b', 'Hold the lane', 'Giữ làn'), Q('Minimum speed on an expressway, unless signs say otherwise:', 'Tốc độ tối thiểu trên cao tốc:', ['40 km/h', '60 km/h', '80 km/h'], 1, '60 minimum, 120 maximum, signs prevail.'),
      go('x', 'Slow in the right lane, signal, exit', 'Vào làn phải, xi nhan, ra'), park()], length=1400, focus=['no_yield_priority', 'tailgating'], altMap='ct', alt=dict(  # the real approach road of the Long Thành expressway: no kerb to park at, so it ends at speed
      brief='Onto the real Long Thành expressway approach. Match the flow before you merge, keep above 60, keep the gap, and do not even think about stopping or using the emergency lane.',
      start={'road': '^Lương Định Của$'}, length=4200, course=[C('a', 'road', cls='motorway', len=2000, at=350, min=100, max=5000), C('b', 'road', cls='motorway', len=2000, at=1900, min=800, max=5000, same=True), C('x', 'road', cls='motorway', len=2000, at=3000, min=800, max=5000, same=True)],
      steps=[go('a', 'Signal, give way, join the expressway at its speed', 'Xi nhan, nhường đường, nhập làn cao tốc'), speed(62, 80, 12, 'Hold 62 to 80 km/h for 12 seconds. The minimum is 60', 'Giữ 62 đến 80 km/h, tối thiểu 60'),
             Q('Your car fails on an expressway. First:', 'Xe hỏng trên cao tốc. Trước tiên:', ['Stop in your lane, hazards on', 'Get into the emergency lane, hazards on', 'Reverse to the last exit'], 1, 'Emergency lane with hazards. If you cannot get there: hazards, a warning 150 m behind, and report it. Never reverse.'),
             dict(type='lanes', count=2, text='Move left and back right, signalling both', textVi='Chuyển làn trái rồi về làn phải'), go('b', 'Keep the gap behind the car ahead', 'Giữ khoảng cách'),
             Q('Minimum speed on an expressway, unless signs say otherwise:', 'Tốc độ tối thiểu trên cao tốc:', ['40 km/h', '60 km/h', '80 km/h'], 1, '60 minimum, 120 maximum, signs prevail.'), go('x', 'Hold your lane to the end', 'Giữ làn đến hết bài')]))

# ---------------------------------------------------------------- 7
m('c7_park', 7, 'Twenty-five centimetres', 'Đỗ xe sát lề',
  'Legal parking: right side, facing with traffic, within 0.25 m of the kerb, 5 m clear of junctions, never on a crossing, bridge or bus stop. The scooter behind you is watching.',
  ['P.131a', 'law:illegal_park', 'law:illegal_stop'], [C('p1', 'spot', min=120), C('p2', 'spot', min=200), END], [
      park('p1', 'Practice park within 0.5 m (the legal limit is 0.25 m)', 'Tập đỗ: dưới 0,5 m (luật: 0,25 m)', gap=.5),
      Q('How close to a junction may you park?', 'Được đỗ cách nơi giao nhau tối thiểu:', ['1 m', '3 m', '5 m'], 2, 'Five metres from the edge of the junction.', 'P.131a'), park('p2', 'Again, within 0.25 m this time', 'Lần này dưới 0,25 m', gap=.25),
      Q('Parking on the left side of a one-way street is:', 'Đỗ bên trái đường một chiều:', ['Allowed', 'Forbidden', 'Allowed at night'], 1, 'Stop and park on the right in the direction of travel.'), park('end', 'Last one: tidy and legal', 'Lần cuối', gap=.25)],
  start={'cls': ['residential', 'tertiary']}, length=800, density=.3, chaos=.1, focus=['illegal_park', 'illegal_stop'])

m('c7_uturn', 7, 'Other way, legally', 'Quay đầu xe',
  'Two U-turns where they are allowed. Slow, left lane, signal, yield to everyone, turn. Never on a crossing, a bridge, a one-way street or under a no U-turn sign.',
  ['P.124a', 'law:illegal_uturn'], [C('a', 'uturn', min=150, max=3500), C('b', 'uturn', min=100, max=3500), END], [
      dict(type='uturn', at='a', text='U-turn at the marked opening: left lane, signal, yield', textVi='Quay đầu ở nơi được phép'),
      Q('A sign bans U-turns (P.124a). May you still turn left there?', 'Biển cấm quay đầu P.124a: có được rẽ trái không?', ['Yes', 'No', 'Only motorbikes'], 0, 'P.124a bans U-turns only. No left turn is a separate sign.', 'P.124a'),
      dict(type='uturn', at='b', text='And back again', textVi='Quay đầu lần nữa'), park()], length=1300, density=.35, chaos=.15, focus=['illegal_uturn', 'turn_no_signal'], fail=['collision', 'illegal_uturn'])

# ---------------------------------------------------------------- 8
m('c8_mock', 8, 'Mock road test', 'Thi thử đường trường',
  'Everything at once: belt, signals, lights, a turn each way, a U-turn if there is one, a pedestrian with poor timing, and a tidy finish. No ribbon on the road, just instructions.',
  ['exam:roadTest'], [C('a', 'right', min=150), C('b', 'left', control='signal', min=80), C('c', 'junction', control=['equal', 'priority'], yields=True, min=80), C('u', 'uturn', min=80, max=2500, optional=True), C('e', 'road', min=150, len=50), END], [
      chk(['belt', 'engine', 'look_left', 'left'], 'Belt, engine, look, left indicator', 'Thắt dây, nổ máy, quan sát, xi nhan trái'), go('a', 'Turn right as directed', 'Rẽ phải'), go('b', 'Left at the lights', 'Rẽ trái ở ngã tư có đèn'),
      go('c', 'Handle the junction by the rules', 'Xử lý nơi giao nhau'), dict(type='uturn', at='u', text='U-turn where permitted', textVi='Quay đầu xe'), go('e', 'Watch for pedestrians', 'Chú ý người đi bộ'),
      park(text='Pull over on the right, handbrake, P or N', gap=.4)],
  events=[ev('b', 90, 'light', color='red', secs=8), ev('e', 70, 'pedDart', ahead=28, speed=2)], start={'cls': BIG + ['residential']}, length=1700, density=.5, chaos=.3, ribbon=False,
  fail=['collision', 'red_light', 'wrong_way', 'no_entry', 'no_yield_ped'])

ranks = [[0, 'Người mới', 'L plate'], [200, 'Học viên', 'Learner, mostly in second gear'], [500, 'Biết xi nhan', 'Knows what the stalk does'], [900, 'Tài non', 'Junior driver, senior confidence'],
         [1400, 'Bạn của xe ôm', 'Respected by at least one xe ôm'], [2000, 'Thổ địa Quận 7', 'Local spirit of District 7'], [2700, 'Tay lái lụa', 'Silk hands on the wheel'],
         [3500, 'Bác tài', 'Veteran driver with a dashboard Buddha'], [4500, 'Sát hạch viên', 'The examiner takes notes from you']]
json.dump({'version': 1, 'chapters': [{'id': a, 'title': b, 'titleVi': c} for a, b, c in chapters], 'ranks': [{'xp': a, 'titleVi': b, 'title': c} for a, b, c in ranks], 'missions': M}, open(OUT, 'w'), ensure_ascii=False, indent=1)
print(len(M), 'missions')
