import $L from '../../services/i18n.js'
import { Index, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import CoreDialog from '../../ui/components/shell/CoreDialog.jsx'
import CoreOption, { OPTION_H } from '../../ui/components/shell/CoreOption.jsx'
import { coreFrame, dp } from '../../ui/components/shell/coreFrame.js'
import { roboto, robotoShift, wrapText } from '../../ui/components/shell/MessageMarkdown.js'
import Spinner from '../../ui/components/Spinner.jsx'
import { qrDataUrl } from '../../ui/components/account/qr.js'
import { theme } from '../../ui/theme.js'
import { textReady } from '../../ui/text.js'
import { canInstallMoonbase, installMoonbase, moonbaseFeatures, moonbaseGuideUrl } from './moonbaseInstall.js'

// The setup wizard's Moonbase dialog: what Moonbase adds on this kind of server, then Install and
// Restart Server for a Jellyfin admin, or a QR code to the install guide for everyone else.
// Props: `api`, `serverType`, `isAdmin`, and `onClose(installed)`. It takes focus as it mounts and
// keeps every key.
const WIDTH = 600
const TEXT = dp(14)
const LINE = TEXT * 1.35
const PAD = dp(24)
const QR = dp(170)
const HINT = dp(12)
const SPIN = 36
// There's no toast on this screen, so the restarting line stays up this long before the dialog closes.
const RESTART_NOTICE_MS = 3000

export default function MoonbaseDialog(props) {
  const [stage, setStage] = createSignal('info')
  const [error, setError] = createSignal('')
  const [cur, setCur] = createSignal(0)
  const [fontsIn, setFontsIn] = createSignal(false)
  let root
  let installed = false
  let closeTimer
  onMount(() => {
    textReady().then(() => setFontsIn(true))
    root.setFocus()
  })
  onCleanup(() => clearTimeout(closeTimer))

  const showLink = () => !canInstallMoonbase(props.serverType, props.isAdmin)
  const busy = () => stage() === 'installing' || stage() === 'restarting'
  const url = () => moonbaseGuideUrl(props.serverType)
  const code = createMemo(() => (showLink() ? qrDataUrl(url()) : ''))

  const go = (next) => {
    setCur(0)
    setStage(next)
  }
  const fail = (e) => {
    setError((e && e.message) || '')
    go('failed')
  }
  const close = () => props.onClose(installed)
  const install = () => {
    go('installing')
    installMoonbase(props.api).then(() => {
      installed = true
      go('installed')
    }, fail)
  }
  const restart = () => {
    go('restarting')
    props.api.restartServer().then(() => {
      closeTimer = setTimeout(close, RESTART_NOTICE_MS)
    }, fail)
  }
  // A restart that failed is tried again on its own, since Moonbase is already on disk.
  const actions = createMemo(() => {
    const st = stage()
    if (busy()) return []
    const out = []
    if (st === 'info' && !showLink()) out.push({ icon: 'downloadRounded', label: $L('Install'), run: install })
    if (st === 'failed') out.push({ icon: 'game_refresh', label: $L('Try Again'), run: installed ? restart : install })
    if (st === 'installed') out.push({ icon: 'restartAltRounded', label: $L('Restart Server'), run: restart })
    out.push({ icon: 'acc_closeRounded', label: $L('Close'), run: close })
    return out
  })
  const status = () => {
    const st = stage()
    if (st === 'installing') return $L('Installing Moonbase...')
    if (st === 'restarting') return $L("The server is restarting. Moonbase turns on once it's back.")
    if (st === 'installed') return $L('Moonbase is installed. It turns on when the server restarts, which stops anything playing right now.')
    if (st === 'failed') return installed ? error() : $L("Moonbase couldn't be installed. {error}").replace('{error}', error())
    return ''
  }

  const laid = createMemo(() => {
    fontsIn()
    const t = theme()
    const link = showLink()
    const bodyW = dp(WIDTH) - 2
    const colW = bodyW - 2 * PAD - (link ? PAD + QR : 0)
    const texts = []
    const checks = []
    const lines = (str, x, top, w, color) => {
      const wrapped = wrapText(str, TEXT, 'regular', w)
      wrapped.forEach((ln, i) => texts.push({ t: ln, x, y: top + i * LINE + robotoShift(TEXT), color }))
      return wrapped.length * LINE
    }
    let y = dp(4)
    y += lines($L('Moonbase is free and runs on your server. With it, Moonfin gets:'), PAD, y, colW, t.os(0.7))
    moonbaseFeatures(props.serverType).forEach((feature) => {
      y += dp(6)
      checks.push({ x: PAD, y: y + dp(2) })
      y += lines(feature, PAD + dp(26), y, colW - dp(26), t.os(0.7))
    })
    if (link) {
      y += dp(12)
      const text = props.isAdmin
        ? $L("It takes a few steps on your server to install. They're all at this link.")
        : $L('Only a server admin can install it. Send them this link.')
      y += lines(text, PAD, y, colW, t.onSurface)
    }
    const qrBottom = link ? dp(4) + QR + dp(8) + HINT * 1.17 : 0
    const statusY = Math.max(y, qrBottom) + dp(12)
    let actionsY = statusY
    const said = status()
    if (said) {
      const x = PAD + (busy() ? SPIN + dp(12) : 0)
      actionsY += Math.max(lines(said, x, statusY, bodyW - PAD - x, stage() === 'failed' ? '#ff5252ff' : t.onSurface), busy() ? SPIN : 0) + dp(12)
    }
    const count = actions().length
    return { link, texts, checks, qrX: PAD + colW + PAD, statusY, actionsY, bodyH: actionsY + (count ? dp(5) + count * OPTION_H : 0) }
  })
  const L = createMemo(() => coreFrame({ title: 'Moonbase', width: WIDTH, bodyH: laid().bodyH }))

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      pointerModal
      onUp={() => {
        if (cur() > 0) setCur(cur() - 1)
        return true
      }}
      onDown={() => {
        if (cur() < actions().length - 1) setCur(cur() + 1)
        return true
      }}
      onEnter={() => {
        const action = actions()[cur()]
        if (action) action.run()
        return true
      }}
      onBack={() => {
        if (!busy()) close()
        return true
      }}
      onKeyPress={() => true}
    >
      <CoreDialog title="Moonbase" width={WIDTH} bodyH={laid().bodyH} />
      <view x={L().bodyX} y={L().bodyY} width={L().bodyW} height={L().bodyH} clipping>
        <view>
          <Index each={laid().checks}>
            {(c) => <view x={c().x} y={c().y} width={dp(16)} height={dp(16)} src="icons/checkCircle.webp" color={theme().os(0.7)} />}
          </Index>
        </view>
        <view>
          <Index each={laid().texts}>
            {(x) => (
              <text fontFamily={roboto('regular', x().t)} fontSize={TEXT} x={x().x} y={x().y} lineHeight={LINE} color={x().color}>
                {x().t}
              </text>
            )}
          </Index>
        </view>
        <view alpha={laid().link ? 1 : 0} x={laid().qrX} y={dp(4)}>
          <view width={QR} height={QR} borderRadius={dp(12)} color="#ffffffff">
            <view x={dp(10)} y={dp(10)} width={dp(150)} height={dp(150)} src={code() || undefined} />
          </view>
          <text
            fontFamily={roboto()}
            fontSize={HINT}
            y={QR + dp(8) + robotoShift(HINT)}
            lineHeight={HINT * 1.17}
            maxWidth={QR}
            contain="width"
            textAlign="center"
            color={theme().os(0.7)}
          >
            {$L('Scan with your phone')}
          </text>
        </view>
        <Spinner x={PAD} y={laid().statusY + (LINE - SPIN) / 2} size={SPIN} alpha={busy() ? 1 : 0} />
        <view y={laid().actionsY} alpha={actions().length ? 1 : 0}>
          <view width={L().bodyW} height={dp(1)} color={theme().os(0.08)} />
          <view y={dp(5)}>
            <Index each={actions()}>
              {(a, i) => (
                <CoreOption
                  y={i * OPTION_H}
                  width={L().bodyW}
                  icon={a().icon}
                  label={a().label}
                  focused={i === cur()}
                  onPointerOver={() => cur() !== i && setCur(i)}
                />
              )}
            </Index>
          </view>
        </view>
      </view>
    </view>
  )
}
