'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FocusBar } from '@/components/focus-bar';
import { ArrowLeft, ArrowRight, Bot, Grid2X2, Maximize, Minimize, RotateCcw, UsersRound } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  SIDE, SIDES, chooseAiMove, newMatch, nextRound, play,
  type Difficulty, type Mark, type Match, type MatchMode, type Side, type Target,
} from '@/lib/sos/game';

const difficulties: Record<Difficulty, string> = {
  easy: 'Kolay', medium: 'Orta', hard: 'Zor',
};

export default function SosPage() {
  const [mode, setMode] = useState<MatchMode>('local');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [target, setTarget] = useState<Target>(3);
  const [side, setSide] = useState<Side>(5);
  const [match, setMatch] = useState<Match | null>(null);
  const [mark, setMark] = useState<Mark>('S');
  const [focus, setFocus] = useState(false);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState(0);
  const round = match?.round;
  const aiTurn = !!match && match.mode === 'ai' && round?.turn === 1 && !round.finished;

  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const update = () => setBoardSize(Math.round(el.getBoundingClientRect().width));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [match]);

  // SOS çizgisi iki uç karenin merkezinden geçer; ölçümler render sırasında DEĞİL
  // (ref yasağı), yerleşim bittikten sonra gerçek DOM konumlarından alınır —
  // odak görünümü ve her tahta ölçeğinde isabetli kalır.
  type Stroke = { x1: number; y1: number; x2: number; y2: number; player: 0 | 1 };
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  useEffect(() => {
    const wrap = boardRef.current;
    if (!wrap || !round) { setStrokes([]); return; }
    const buttons = wrap.querySelectorAll('button');
    const outer = wrap.getBoundingClientRect();
    const center = (index: number) => {
      const rect = buttons[index]?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return { x: rect.left - outer.left + rect.width / 2, y: rect.top - outer.top + rect.height / 2 };
    };
    setStrokes(round.sosLines.map((line) => {
      const a = center(line.cells[0]);
      const b = center(line.cells[2]);
      return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, player: line.player };
    }));
  }, [round, boardSize, focus]);

  useEffect(() => {
    const syncFullscreen = () => {
      if (!document.fullscreenElement) setFocus(false);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    if (!match || !aiTurn) return;
    const timer = window.setTimeout(() => {
      setMatch((current) => {
        if (!current || current.mode !== 'ai' || current.round.turn !== 1 || current.round.finished) return current;
        const move = chooseAiMove(current.round, current.difficulty);
        return move ? play(current, move) : current;
      });
    }, 420);
    return () => window.clearTimeout(timer);
  }, [match, aiTurn]);

  function start() {
    setMatch(newMatch(mode, difficulty, target, side));
    setMark('S');
  }
  function put(index: number) {
    setMatch((current) =>
      current && !(current.mode === 'ai' && current.round.turn === 1)
        ? play(current, { index, mark }) : current,
    );
  }
  async function toggleFocus() {
    if (focus) {
      setFocus(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    } else {
      setFocus(true);
      await document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }

  const playerName = (player: 0 | 1) =>
    player === 0 ? '1. oyuncu' : match?.mode === 'ai' ? 'Yapay zekâ' : '2. oyuncu';

  return (
    <div className={`app-shell sos-page ${focus ? 'sos-focus' : ''}`}>
      {focus && <FocusBar onExit={() => void toggleFocus()} />}
      <header className="site-header">
        <div className="header-start">
          <Link href="/" className="quiet-button back-link" aria-label="Geri, oyunlar listesine dön"><ArrowLeft size={18} /><span>Geri</span></Link>
          <Link className="brand" href="/" aria-label="Zihin Atölyesi ana sayfa">
          <span className="brand-icon"><Grid2X2 /></span>
          <span>zihin<span className="brand-light"> atölyesi</span><small>KÜÇÜK ADIMLAR, BÜYÜK KEŞİFLER</small></span>
        </Link>
        </div>
      </header>
      <main className="sos-main">
        <div className="sos-heading">
          <span className="home-kicker">STRATEJİ OYUNU</span>
          <h1>SOS<span>.</span></h1>
          <p>Bir kare seç, S veya O yerleştir. Yatay, dikey ya da çapraz her SOS bir puan kazandırır.</p>
        </div>
        {!match ? (
          <section className="sos-setup" aria-labelledby="sos-setup-title">
            <h2 id="sos-setup-title">Nasıl oynayalım?</h2>
            <div className="sos-field"><span>Rakip</span><div className="sos-options">
              <button className={mode === 'local' ? 'selected' : ''} onClick={() => setMode('local')} aria-pressed={mode === 'local'}><UsersRound size={20} /> Aynı cihazda iki kişi</button>
              <button className={mode === 'ai' ? 'selected' : ''} onClick={() => setMode('ai')} aria-pressed={mode === 'ai'}><Bot size={20} /> Yapay zekâ</button>
            </div></div>
            {mode === 'ai' && <div className="sos-field"><span>Yapay zekâ seviyesi</span><div className="sos-options">
              {(['easy', 'medium', 'hard'] as Difficulty[]).map((value) => <button key={value} className={difficulty === value ? 'selected' : ''} onClick={() => setDifficulty(value)} aria-pressed={difficulty === value}>{difficulties[value]}</button>)}
            </div></div>}
            <div className="sos-field"><span>Tahta boyutu</span><div className="sos-options">
              {SIDES.map((value) => <button key={value} className={side === value ? 'selected' : ''} onClick={() => setSide(value)} aria-pressed={side === value}>{value}×{value}{value === 5 ? ' · hızlı' : ' · geniş'}</button>)}
            </div></div>
            <div className="sos-field"><span>Seriyi kazanan</span><div className="sos-options">
              {([3, 5, 10] as Target[]).map((value) => <button key={value} className={target === value ? 'selected' : ''} onClick={() => setTarget(value)} aria-pressed={target === value}>{value} galibiyet</button>)}
            </div></div>
            <button className="primary-button sos-start" onClick={start}>Maçı başlat <ArrowRight size={18} /></button>
            <p className="sos-rule">SOS yapan puan alır ve bir kez daha oynar. Tahta dolunca puanı yüksek olan raundu kazanır. Eşitlikte raund tekrarlanır.</p>
          </section>
        ) : (
          <div className="sos-play-layout">
            <section className="sos-game-panel" aria-label="SOS oyun tahtası">
              <div className="sos-scoreline">
                <div className={`player-one ${round?.turn === 0 && !round.finished ? 'active' : ''}`}><span><i className="sos-dot" />1. oyuncu</span><strong>{match.wins[0]}<small> / {match.target} galibiyet</small></strong><em>{round?.scores[0]} puan</em></div>
                <span className="sos-versus">—</span>
                <div className={`player-two ${round?.turn === 1 && !round.finished ? 'active' : ''}`}><span><i className="sos-dot" />{playerName(1)}</span><strong>{match.wins[1]}<small> / {match.target} galibiyet</small></strong><em>{round?.scores[1]} puan</em></div>
              </div>
              <output className={`sos-status ${round?.turn === 0 ? 'turn-one' : 'turn-two'}`} aria-live="polite">
                <strong>
                {round?.finished
                  ? round.winner === null ? 'Berabere! Bu raund için galibiyet yazılmadı.' : `${playerName(round.winner)} raundu kazandı!`
                  : aiTurn ? 'Yapay zekâ düşünüyor…' : `SIRA: ${playerName(round!.turn)}`}
                </strong>
                <span>{match.roundNumber}. raund</span>
              </output>
              <div className={`sos-board-wrap cells-${round?.size ?? SIDE}`} ref={boardRef}>
                <div className={`sos-board cells-${round?.size ?? SIDE}`} style={{ gridTemplateColumns: `repeat(${round?.size ?? SIDE}, 1fr)` }}>
                  {round?.board.map((cell, index) => (
                    <button key={index} type="button"
                      className={`${index === round.lastMove?.index ? 'last' : ''} ${cell ? `sos-owner-${round.owners[index]}` : ''}`}
                      aria-label={`${Math.floor(index / (round?.size ?? SIDE)) + 1}. satır ${index % (round?.size ?? SIDE) + 1}. sütun${cell ? `, ${cell}` : ', boş'}${index === round.lastMove?.index ? ', son hamle' : ''}`}
                      disabled={!!cell || round.finished || aiTurn}
                      onClick={() => put(index)}>{cell}</button>
                  ))}
                </div>
                {boardSize > 0 && strokes.length > 0 && (
                  <svg className="sos-scribe" viewBox={`0 0 ${boardSize} ${boardSize}`} aria-hidden="true">
                    {strokes.map((s, key) => (
                      <line key={key} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} className={`owner-${s.player}`} />
                    ))}
                  </svg>
                )}
              </div>
              <div className="sos-controls">
                <div className="sos-mark-picker" aria-label="Yerleştirilecek harf">
                  {(['S', 'O'] as Mark[]).map((value) => <button key={value} className={mark === value ? 'selected' : ''} aria-pressed={mark === value} onClick={() => setMark(value)} disabled={round?.finished}>{value}</button>)}
                </div>
                <button className="quiet-button" onClick={toggleFocus} aria-label={focus ? 'Odak görünümünden çık' : 'Tahtayı büyüt'}>{focus ? <Minimize size={19} /> : <Maximize size={19} />}<span>{focus ? 'Küçült' : 'Büyüt'}</span></button>
                {focus && <Link href="/" className="quiet-button sos-games-link"><Grid2X2 size={17} /><span>Oyunlar</span></Link>}
              </div>
              <p className="sos-last">{round?.lastMove ? `Son hamle: ${playerName(round.lastMove.player)} ${round.lastMove.mark} koydu${round.lastMove.points ? `, ${round.lastMove.points} SOS yaptı` : ''}.` : 'Başlamak için bir harf seç ve boş bir kareye dokun.'}</p>
            </section>
            <aside className="sos-side">
              <h2>Oyun bilgisi</h2>
              <p>{match.mode === 'ai' ? `Yapay zekâ · ${difficulties[match.difficulty]}` : 'Aynı cihazda iki kişi'} · {match.target} galibiyetlik seri · {match.round.size}×{match.round.size} tahta</p>
              <ul><li>SOS yatay, dikey ve çapraz kurulabilir.</li><li>Bir hamlede birden fazla SOS yapabilirsin.</li><li>SOS yapan oyuncu yeniden oynar.</li><li>Tur bitince daha çok puan alan kazanır.</li></ul>
              <button className="text-button" onClick={() => setMatch(null)}>Maç ayarlarına dön</button>
            </aside>
          </div>
        )}
        <Dialog open={!!round?.finished} onOpenChange={() => undefined}>
          <DialogContent className="workshop-dialog game-result-dialog" showCloseButton={false}>
            <DialogTitle>{match?.champion !== null && match?.champion !== undefined ? `${playerName(match.champion)} seriyi kazandı!` : round?.winner === null ? 'Raund berabere' : `${playerName(round?.winner ?? 0)} kazandı`}</DialogTitle>
            <DialogDescription>Raund puanı {round?.scores[0]} – {round?.scores[1]} · Seri {match?.wins[0]} – {match?.wins[1]}</DialogDescription>
            {match?.champion === null && <button className="primary-button" onClick={() => setMatch((current) => current ? nextRound(current) : current)}>Sonraki raund <ArrowRight size={18} /></button>}
            <button className="quiet-button" onClick={() => setMatch(newMatch(match!.mode, match!.difficulty, match!.target, match!.size))}><RotateCcw size={17} /> Yeniden maç</button>
            <Link href="/" className="text-button">Diğer oyunlara geç</Link>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
