import { Building2, ChevronDown, Clock3, MapPin, TrainFront } from 'lucide-react'
import { CustomSelect } from './CustomSelect'
import { commercialOptions, metroOptions, tierNames, type useRentBenchmarks } from './rentBenchmarks'
import './rentBenchmarks.css'

const money = (value: number) => '¥' + value.toLocaleString('zh-CN')

export function RentBenchmarkCard({ benchmark, onApply }: {
  benchmark: ReturnType<typeof useRentBenchmarks>
  onApply: (monthlyRent: number, marketRent: number, message: string) => void
}) {
  const { district, price, dataset, tier, features, hub, metro, commercial, selected, matches, recommended,
    offline, selectDistrict, updatePreferences } = benchmark
  const groups = [...new Set(matches.map(match => match.district.tierGroup))]
  const base = district.rents[tier]
  const delta = base.delta === 0 ? '持平' : (base.delta > 0 ? '+' : '−') + money(Math.abs(base.delta))
  const apply = (kind: 'market' | 'affordable') => {
    const name = kind === 'market' ? '市场均价' : '保租房价'
    onApply(price[kind], price.market, '已套用' + district.district + name + ' · ' + money(price[kind]) + '/月')
  }

  return <section className="rent-benchmark" aria-label="工作选址与周边匹配">
    <header>
      <MapPin size={17} aria-hidden="true" />
      <h3>工作选址与周边匹配</h3>
      <span className="rent-tier">{tierNames[tier]}</span>
    </header>
    <div className="rent-preferences">
      <div className="rent-work-field">
        <span>工作位置参考</span>
        <CustomSelect
          ariaLabel="工作位置参考"
          icon={Building2}
          value={hub.id}
          options={dataset.workHubs.map(item => ({ value: item.id, label: item.name }))}
          onChange={hubId => updatePreferences({ hubId })}
        />
      </div>
      <fieldset><legend>离地铁多少米</legend>
        <div className="rent-chips metro">
          {metroOptions.map(option => <button type="button" key={option.meters} data-metro={option.meters}
            aria-pressed={option === metro} onClick={() => updatePreferences({ meters: option.meters })}>
            <strong>≤{option.meters}m</strong>
            <small>{option.access}{option.minutes}分</small><small>{option.premium}</small>
          </button>)}
        </div>
      </fieldset>
      <fieldset><legend>是否需要商圈</legend>
        <div className="rent-chips commercial">
          {commercialOptions.map(option => <button type="button" key={option.id} data-commercial={option.id}
            aria-pressed={option === commercial} onClick={() => updatePreferences({ commercialId: option.id })}>
            <strong>{option.label}</strong><small>{option.premium}</small>
          </button>)}
        </div>
      </fieldset>
    </div>
    <section className="rent-recommended" aria-label="TOP 3 推荐区">
      <h4>TOP 3 推荐区</h4>
      <div className="rent-top-list">
        {recommended.map(({ district: area, commute, price: quote }, index) =>
          <button type="button" key={area.id} data-recommend={area.id}
            aria-pressed={area.id === district.id} onClick={() => selectDistrict(area.id)}>
            <strong><i>{index + 1}</i>{area.district}</strong>
            <small>约 {commute} 分钟</small><small>{money(quote.market)}/月</small>
          </button>)}
      </div>
    </section>
    <section className="rent-current" aria-label="当前片区报价" data-district-id={district.id}
      data-market={price.market} data-affordable={price.affordable} data-commute={selected.commute}
      data-rail={selected.rail} data-walk={selected.walk}>
      <h4>{district.name}</h4>
      <p className="rent-commute"><TrainFront size={14} aria-hidden="true"/>
        <strong>单程约 {selected.commute} 分钟</strong><span>{metro.access} {selected.walk} + 轨交 {selected.rail} 分</span>
      </p>
      <p className="rent-lines">{district.metroLines.join(' · ')}</p>
      <div className="rent-feature-tags" aria-label="当前房型配置租金修正">
        {features.tags.map(tag => (
          <span key={tag.label} className={'rent-feature-tag' + (tag.tone === 'discount' ? ' is-discount' : tag.tone === 'neutral' ? ' is-neutral' : '')}>
            {tag.label}
          </span>
        ))}
      </div>
      <dl className="rent-quotes">
        <div><dt>市场参考均价</dt><dd key={'m-' + price.market} className="rent-price-pop">{money(price.market)}<small>/月</small></dd></div>
        <div><dt>保租房参考价</dt><dd key={'a-' + price.affordable} className="rent-price-pop">{money(price.affordable)}<small>/月</small></dd></div>
      </dl>
      <div className="rent-apply">
        <button type="button" onClick={() => apply('market')}>套用市场均价</button>
        <button type="button" onClick={() => apply('affordable')}>套用保租房价</button>
      </div>
      <p className="rent-baseline">市场基准区间 ¥{base.range} · 较上次{delta}</p>
    </section>
    <details className="rent-all">
      <summary>比较上海 {matches.length} 区 <ChevronDown size={15} aria-hidden="true"/></summary>
      <div className="rent-districts" role="group" aria-label="选择上海片区">
        {groups.map(group => <section key={group}>
          <h5>{group}</h5>
          {matches.filter(match => match.district.tierGroup === group).map(({ district: area, commute, price: quote }) =>
            <button type="button" key={area.id} data-district={area.id} aria-pressed={area.id === district.id}
              onClick={event => {
                selectDistrict(area.id)
                const details = event.currentTarget.closest('details')
                if (details) {
                  details.open = false
                  details.querySelector('summary')?.focus({ preventScroll: true })
                }
              }}>
              <span className="rent-row-head"><strong>{area.district}</strong><span>约 {commute} 分钟</span></span>
              <span>市场 {money(quote.market)} · 保租 {money(quote.affordable)}</span>
              <small>{area.metroLines.join(' · ')}</small>
            </button>)}
        </section>)}
      </div>
    </details>
    <footer>
      <div><Clock3 size={12} aria-hidden="true" /><span>{offline ? '离线参考 · 数据更新于' : '基准数据更新于'} <time>{dataset.updatedAt}</time></span></div>
      <p>通勤按片区位置、轨交线路及到站时间估算。推荐综合通勤、本房型月租及商圈偏好。</p>
      {dataset.changelog[0] && <details><summary>行情更新记录</summary><p>{dataset.changelog[0].summary}</p></details>}
    </footer>
  </section>
}
