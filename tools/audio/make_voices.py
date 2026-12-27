#!/usr/bin/env python3
"""Regenerate assets/audio/voice/*.mp3 + manifest.json with Piper TTS.
Usage: <venv with piper-tts>/bin/python tools/audio/make_voices.py <dir with vi_VN-vais1000-medium / en_GB-alba-medium .onnx> [--only id,id]
Needs ffmpeg. Voices: rhasspy/piper-voices (see assets/audio/CREDITS.md)."""
import sys, os, re, json, wave, subprocess, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets/audio/voice')
C = {}  # id -> (lang, text, en, speak)

def vi(i, text, en, speak=None): C[i] = ('vi', text, en, speak)
def en(i, text, speak=None): C[i] = ('en', text, None, speak)

# ---- yard exam computer (sa hinh, class B) ----
vi('yard.ready', 'Thí sinh chuẩn bị. Thắt dây an toàn và chờ hiệu lệnh xuất phát.', 'Get ready. Fasten your seat belt and wait for the start signal.')
vi('yard.start', 'Đã có hiệu lệnh, xuất phát.', 'Start signal given, move off.')
for n, (t, e) in enumerate([
 ('Xuất phát', 'Moving off'), ('Dừng xe nhường đường cho người đi bộ', 'Stop and yield to pedestrians'),
 ('Dừng và khởi hành xe ngang dốc', 'Hill stop and start'), ('Qua vệt bánh xe và đường hẹp vuông góc', 'Wheel tracks and narrow right-angle road'),
 ('Qua ngã tư có đèn tín hiệu giao thông', 'Signalled intersection'), ('Qua đường vòng quanh co', 'S-bend'),
 ('Ghép xe dọc vào nơi đỗ', 'Reverse bay parking'), ('Ghép xe ngang vào nơi đỗ', 'Parallel parking'),
 ('Tạm dừng ở chỗ có đường sắt chạy qua', 'Stop at a railway crossing'), ('Thay đổi số trên đường bằng', 'Gear change on the flat'), ('Kết thúc', 'Finish')], 1):
    vi(f'yard.b{n:02d}', f'Bài thi số {n}: {t}.', f'Exercise {n}: {e}.')
vi('yard.done', 'Hoàn thành bài thi.', 'Exercise complete.')
for k, t, e in [
 ('line', 'Xe chạm vạch', 'Wheel on the line'), ('curb', 'Bánh xe đè lên vỉa', 'Wheel on the kerb'),
 ('stall', 'Xe chết máy', 'Engine stalled'), ('overtime', 'Quá thời gian', 'Time exceeded'),
 ('total_time', 'Quá tổng thời gian thi', 'Total exam time exceeded'), ('danger', 'Tình huống nguy hiểm', 'Emergency situation'),
 ('seatbelt', 'Không thắt dây an toàn', 'Seat belt not fastened'), ('signal_on', 'Không bật xi nhan', 'Indicator not switched on'),
 ('signal_off', 'Không tắt xi nhan', 'Indicator not cancelled'), ('stop_pos', 'Dừng xe không đúng vị trí quy định', 'Stopped in the wrong position'),
 ('no_stop', 'Không dừng xe theo quy định', 'Failed to stop'), ('rollback', 'Xe bị tụt dốc', 'Rolled back on the slope'),
 ('hill_late', 'Không khởi hành xe trong thời gian quy định', 'Did not move off in time'), ('red', 'Vi phạm tín hiệu đèn giao thông', 'Traffic light violation'),
 ('rpm', 'Động cơ quá số vòng quay quy định', 'Engine over-revving'), ('speed', 'Quá tốc độ quy định', 'Speed limit exceeded'),
 ('collision', 'Xe va chạm chướng ngại vật', 'Collision with an obstacle'), ('off_course', 'Đi không đúng hình thi', 'Wrong course'),
 ('gear', 'Không đạt yêu cầu về số và tốc độ', 'Gear and speed requirement not met'), ('handbrake', 'Không nhả phanh tay', 'Handbrake not released'),
 ('accident', 'Gây tai nạn', 'Caused an accident')]:
    vi(f'yard.pen.{k}', t + '.', e + '.')
W = {5: 'năm', 10: 'mười', 25: 'hai mươi lăm'}
for p, w in W.items():
    vi(f'yard.minus{p}', f'Trừ {p} điểm.', f'Minus {p} points.', f'Trừ {w} điểm.')
vi('yard.line5', 'Chạm vạch, trừ 5 điểm.', 'Touched a line, minus 5 points.', 'Chạm vạch, trừ năm điểm.')
vi('yard.disqualified', 'Truất quyền thi.', 'Disqualified.')
vi('yard.pass', 'Chúc mừng, bạn đã đạt.', 'Congratulations, you passed.')
vi('yard.fail', 'Rất tiếc, bạn không đạt.', 'Sorry, you did not pass.')

# ---- road test examiner ----
for k, t, e in [
 ('start', 'Thắt dây an toàn, bắt đầu xuất phát.', 'Fasten your seat belt and move off.'),
 ('upshift', 'Tăng số, tăng tốc.', 'Change up and speed up.'), ('downshift', 'Giảm số, giảm tốc độ.', 'Change down and slow down.'),
 ('right_next', 'Rẽ phải ở ngã tư tiếp theo.', 'Turn right at the next junction.'), ('left_next', 'Rẽ trái ở ngã tư tiếp theo.', 'Turn left at the next junction.'),
 ('straight', 'Đi thẳng qua ngã tư.', 'Go straight over the junction.'), ('stop_right', 'Dừng xe bên phải.', 'Pull over on the right.'),
 ('uturn', 'Quay đầu xe ở nơi được phép.', 'Make a U-turn where permitted.'), ('lane_left', 'Chuyển làn sang trái.', 'Change to the left lane.'),
 ('lane_right', 'Chuyển làn sang phải.', 'Change to the right lane.'), ('move_off', 'Khởi hành.', 'Move off.'),
 ('end', 'Kết thúc bài thi đường trường.', 'End of the road test.')]:
    vi('road.' + k, t, e)

# ---- navigation, both languages ----
NAV = [
 ('left', 'Rẽ trái.', 'Turn left.'), ('right', 'Rẽ phải.', 'Turn right.'), ('straight', 'Đi thẳng.', 'Go straight ahead.'),
 ('uturn', 'Quay đầu xe.', 'Make a U-turn.'), ('keep_left', 'Đi về bên trái.', 'Keep left.'), ('keep_right', 'Đi về bên phải.', 'Keep right.'),
 ('rb1', 'Tại vòng xuyến, đi theo lối ra thứ nhất.', 'At the roundabout, take the first exit.'),
 ('rb2', 'Tại vòng xuyến, đi theo lối ra thứ hai.', 'At the roundabout, take the second exit.'),
 ('rb3', 'Tại vòng xuyến, đi theo lối ra thứ ba.', 'At the roundabout, take the third exit.'),
 ('rb4', 'Tại vòng xuyến, đi theo lối ra thứ tư.', 'At the roundabout, take the fourth exit.'),
 ('in50', 'Còn năm mươi mét.', 'In fifty metres.'), ('in100', 'Còn một trăm mét.', 'In one hundred metres.'),
 ('in200', 'Còn hai trăm mét.', 'In two hundred metres.'), ('in500', 'Còn năm trăm mét.', 'In five hundred metres.'),
 ('arrived', 'Bạn đã đến nơi.', 'You have arrived.'), ('recalc', 'Đang tính lại đường đi.', 'Recalculating.')]
for k, v, e in NAV:
    vi('nav.vi.' + k, v, e); en('nav.en.' + k, e)

# ---- coach ----
for k, t in {
 'mirror': 'Mirror, signal, shoulder check. In that order, ideally before the turn.',
 'signal': 'The indicator is the stalk. It works much better when used.',
 'signal_cancel': 'Your indicator is still on. You are not turning forever.',
 'shoulder': 'Check your blind spot. There is a scooter in it. There is always a scooter in it.',
 'speed': 'Speed limit. It is a limit, not a starting bid.',
 'slow': 'A bit slow. The scooters are starting to form opinions.',
 'ped': 'Pedestrian crossing. They go first. Yes, even that one.',
 'right_rule': 'No signs, no lights: give way to the vehicle from your right.',
 'priority': 'You are joining a priority road. Wait your turn.',
 'roundabout': 'Roundabout. Give way to vehicles coming from your left.',
 'ambulance': 'Ambulance behind you. Move right and let it through.',
 'red': 'That light was red. It is rarely a suggestion.',
 'yellow': 'Yellow means stop, unless you are already on or past the line.',
 'yellow_close': 'By law, yellow means stop. You were too close this time. Ease off when a green is about to run out.',
 'stop_line': 'Stop behind the line, not on it, and certainly not past it.',
 'yellow_line': 'Yellow lines separate opposite directions. Stay on your side.',
 'solid_line': 'Solid line. No crossing it, however tempting the other lane looks.',
 'wrong_way': 'Wrong way. The oncoming traffic would like a word.',
 'moto_lane': 'That is the motorbike lane. You are not a motorbike.',
 'sidewalk': 'That is the pavement. The car goes on the other bit.',
 'tailgate': 'Too close. Leave a gap big enough for your reaction time.',
 'seatbelt': 'Seat belt. Before anything else.',
 'handbrake': 'Handbrake is still on.',
 'stall': 'Stalled. Clutch down, restart, and pretend that did not happen.',
 'clutch': 'Ease the clutch up to the biting point. Slowly. Slower than that.',
 'gear_up': 'Time to change up. The engine is complaining.',
 'gear_down': 'Change down before the engine gives up.',
 'neutral': 'Select neutral and apply the handbrake while you wait.',
 'phone': 'Leave the phone alone. It can wait.',
 'horn': 'Horn used. Vietnam has noticed. So has nobody.',
 'horn_night': 'No horn in built-up areas between ten at night and five in the morning.',
 'high_beam': 'Dip your headlights. You are blinding everyone.',
 'lights': 'It is dark. Headlights would be a nice touch.',
 'rain': 'Wet road. Longer braking distance. Plan accordingly.',
 'rail': 'Railway crossing. Stop, look, listen. Trains do not swerve.',
 'no_stop': 'No stopping here. The sign was fairly clear about it.',
 'no_uturn': 'No U-turn here. Find a legal one.',
 'no_entry': 'No entry. That red circle meant it.',
 'junction_block': 'Do not enter the junction unless you can leave it.',
 'overtake': 'Overtake on the left, and only when it is actually clear.',
 'crash': 'That was a collision. In real life, stop and stay at the scene.',
 'curb': 'You found the kerb. The wheel would like you not to.',
 'blinker_first': 'Signal early. Surprises are for birthdays.',
 'look_both': 'Look left, look right, then left again.',
 'nice': 'Nicely done.', 'clean': 'Clean. The examiner would have had nothing to write.',
 'praise_yield': 'Good yield. Courtesy points, not official ones.',
 'praise_smooth': 'Smooth. Your passengers kept their coffee.',
 'welcome': 'Seat, mirrors, belt. Then we drive.',
 'pause': 'Take a breath. The road will wait.',
 'retry': 'Again. You are closer than you think.',
}.items():
    en('coach.' + k, t)

def ff(*a):
    return subprocess.run(['ffmpeg', '-hide_banner', '-y', *a], capture_output=True, text=True, check=True).stderr

def main():
    from piper import PiperVoice, SynthesisConfig
    vdir = sys.argv[1]
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    voices = {'vi': PiperVoice.load(os.path.join(vdir, 'vi_VN-vais1000-medium.onnx')),
              'en': PiperVoice.load(os.path.join(vdir, 'en_GB-alba-medium.onnx'))}
    os.makedirs(OUT, exist_ok=True)
    man = {}
    with tempfile.TemporaryDirectory() as tmp:
        for i, (lang, text, tr, speak) in C.items():
            name = i.replace('.', '_') + '.mp3'
            man[i] = {'file': name, 'text': text, 'lang': lang}
            if tr: man[i]['en'] = tr
            if only and i not in only: continue
            raw, trim = os.path.join(tmp, 'a.wav'), os.path.join(tmp, 'b.wav')
            with wave.open(raw, 'wb') as w:
                voices[lang].synthesize_wav(speak or text, w, syn_config=SynthesisConfig(length_scale=1.02 if lang == 'vi' else 1.0))
            sr = 'silenceremove=start_periods=1:start_threshold=-50dB'
            ff('-i', raw, '-af', f'highpass=f=70,{sr},areverse,{sr},areverse,apad=pad_dur=0.08', trim)
            # loop to >=3 s so short clips get a meaningful integrated loudness
            log = ff('-stream_loop', '6', '-i', trim, '-af', 'ebur128', '-f', 'null', '-')
            lufs = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1])
            ff('-i', trim, '-af', f'volume={-18 - lufs:.2f}dB,alimiter=limit=0.89:level=false', '-ac', '1', '-ar', '22050',
               '-c:a', 'libmp3lame', '-b:a', '40k', os.path.join(OUT, name))
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), ensure_ascii=False, indent=0)
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(len(man), 'clips', round(size / 1e6, 2), 'MB')

if __name__ == '__main__': main()
