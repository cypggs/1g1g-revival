// 播放面板 3D 翻转卡：正面播放列表，背面歌词
// 点「歌词」从容翻转到背面，再点一次翻回播放列表
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../stores/appStore'
import { usePlayer } from '../stores/playerStore'
import { get } from '../services/api'
import { controls } from '../hooks/useAudioEngine'
import { PlayerWidget } from './PlayerWidget'

interface LyricLine { time: number; text: string }

function parseLyrics(raw: string): LyricLine[] {
  const lines: LyricLine[] = []
  for (const line of raw.split('\n')) {
    const match = line.match(/\[(\d+):(\d+(?:\.\d+)?)\]/)
    if (!match) continue
    const time = Number(match[1]) * 60 + Number(match[2])
    const text = line.replace(/\[.*?\]/g, '').trim()
    if (text) lines.push({ time, text })
  }
  return lines.sort((a, b) => a.time - b.time)
}

// 卡片背面：同步滚动歌词，点击句子校准播放进度
function LyricsFace() {
  const { lyricsOpen, setLyricsOpen } = useApp()
  const song = usePlayer((s) => s.songs[0])
  const position = usePlayer((s) => s.position)
  const [lines, setLines] = useState<LyricLine[]>([])
  const [missing, setMissing] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!lyricsOpen || !song) return
    let cancelled = false
    setLines([])
    setMissing(false)
    get<{ lrc?: { lyric?: string } }>(`/api/lyrics?id=${song.id}`)
      .then((data) => {
        if (cancelled) return
        const parsed = parseLyrics(data.lrc?.lyric || '')
        if (parsed.length) setLines(parsed)
        else setMissing(true)
      })
      .catch(() => !cancelled && setMissing(true))
    return () => { cancelled = true }
  }, [lyricsOpen, song?.id])

  // 当前行滚动跟随
  const activeIndex = lines.findIndex((l, i) => position >= l.time && (i === lines.length - 1 || position < lines[i + 1].time))
  useEffect(() => {
    const list = listRef.current
    if (!list || activeIndex < 0) return
    const el = list.children[activeIndex] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [activeIndex])

  return (
    <div className="lyrics-face">
      <div className="lyrics-head">
        <span className="lyrics-title">{song ? `${song.name} - ${song.artists.join('/')}` : '歌词'}</span>
        <button title="翻回播放列表" onClick={() => setLyricsOpen(false)}>✕</button>
      </div>
      <div className="lyrics-lines" ref={listRef}>
        {!song && <div className="lyrics-empty">列表为空，播放歌曲后可看歌词</div>}
        {song && missing && <div className="lyrics-empty">暂无歌词</div>}
        {lines.map((line, i) => (
          <div
            key={i}
            className={`lyrics-line${i === activeIndex ? ' active' : ''}`}
            onClick={() => controls.seek(line.time)}
            title="点击校准到此句"
          >
            {line.text}
          </div>
        ))}
      </div>
    </div>
  )
}

export function PlayerCard() {
  const lyricsOpen = useApp((s) => s.lyricsOpen)
  return (
    <div className="flip-scene">
      <div className={`flip-card${lyricsOpen ? ' flipped' : ''}`}>
        <div className="flip-face flip-front">
          <PlayerWidget />
        </div>
        <div className="flip-face flip-back">
          <LyricsFace />
        </div>
      </div>
    </div>
  )
}
