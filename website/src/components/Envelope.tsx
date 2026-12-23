import { useScrollScene } from './useScrollScene'

function slidePhoto(node: HTMLButtonElement, height: number) {
  const box = node.getBoundingClientRect()
  if (box.bottom < 0 || box.top > height) node.removeAttribute('data-override')
  const progress = Math.min(1, Math.max(0, (.76 * height - box.top - box.height / 2) / (.43 * height)))
  const value = progress.toFixed(3)
  if (node.style.getPropertyValue('--scroll') === value) return
  node.style.setProperty('--scroll', value)
}

export function Envelope({ zh }: { zh: boolean }) {
  const ref = useScrollScene(slidePhoto)
  return <section className="wrap keepsake" aria-labelledby="keepsake-title">
    <div>
      <h2 id="keepsake-title">{zh ? <>有些回忆，<br/>值得好好<span>收藏</span>。</> : <>Some memories<br/>are yours to <span>keep</span>.</>}</h2>
      <p>{zh ? '把那天的日落拖进 Stillbox。照片和文件名一起加密，留在你的 Mac 上，无需上传。' : 'Drop that sunset into Stillbox. The photo and its name are encrypted on your Mac. No account, no uploads.'}</p>
    </div>
    <button className="mailer" type="button" ref={ref}
      aria-label={zh ? '打开或合上样片文件袋' : 'Open or close the sample envelope'}
      onClick={e => {
        const node = e.currentTarget
        const progress = Number(getComputedStyle(node).getPropertyValue('--progress'))
        node.dataset.override = progress > .5 ? 'open' : 'closed'
      }}>
      <PhotoEnvelope />
    </button>
  </section>
}

export function PhotoEnvelope() {
  return <span className="packet" aria-hidden="true">
    <span className="flap"><span /></span>
    <span className="insert"><img src="./coast.webp" width="1536" height="1024" alt="" draggable="false"/></span>
    <span className="pocket" />
    <span className="address"><b>STILLBOX</b><span>№ 0724</span></span>
    <span className="postmark">PRIVATE</span>
  </span>
}
