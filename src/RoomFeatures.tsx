import { STOVE_LABELS, withStove, type Room, type StoveType } from './model'
import './roomFeatures.css'

export function RoomFeatures({ room, onRoomChange }: { room: Room; onRoomChange: (room: Room) => void }) {
  const bath = room.ensuite
  const bathType = !bath.enabled ? '无独卫' : bath.wetDrySeparated ? '干湿分离' : '普通独卫'

  return <div className="room-features" role="group" aria-label="房型特征">
    <div role="group" aria-label="楼层">
      {['平层', '复式'].map((label, index) => <button key={label} type="button" aria-pressed={room.loft.enabled === (index === 1)}
        onClick={() => onRoomChange({ ...room, loft: { ...room.loft, enabled: index === 1 } })}>{label}</button>)}
    </div>
    <div role="group" aria-label="卫浴">
      {['干湿分离', '普通独卫', '无独卫'].map(label => <button key={label} type="button" aria-pressed={label === bathType}
        onClick={() => onRoomChange({ ...room, ensuite: { ...bath, enabled: label !== '无独卫', wetDrySeparated: label === '干湿分离' } })}>{label}</button>)}
    </div>
    <div role="group" aria-label="灶台">
      {(['gas', 'induction', 'none'] as StoveType[]).map(stove => <button key={stove} type="button" aria-pressed={room.kitchenette.stoveType === stove}
        onClick={() => onRoomChange({ ...room, kitchenette: withStove(room, stove) })}>{STOVE_LABELS[stove]}</button>)}
    </div>
  </div>
}
