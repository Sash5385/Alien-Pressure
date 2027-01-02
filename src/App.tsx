import { placeTraps } from './game/combat';
import { useMemo, useState } from 'react';
import { Camp } from './Camp';
import { clearMission, clearSave, dailyCampaign, finishMission, loadDaily, recordDaily, load, loadMission, nameCommander, newCampaign, save, saveMission, type Campaign } from './game/campaign';
import { DIFF } from './game/difficulty';
import { createMission } from './game/mission';
import { rtInit } from './game/rt';
import type { Difficulty, GameState } from './game/types';
import { Mission } from './Mission';
import { Title } from './Title';

type Screen_ = 'menu' | 'camp' | 'mission';

export function App() {
  const [saved, setSaved] = useState<Campaign | null>(() => load());
  const [savedSb, setSavedSb] = useState<Campaign | null>(() => load(true));
  const [c, setC] = useState<Campaign | null>(saved);
  const [screen, setScreen] = useState<Screen_>('menu');
  const [mission, setMission] = useState<{ state: GameState; deployed: number[]; before: Campaign; run: number } | null>(null);
  const midSave = useMemo(() => screen === 'menu' ? loadMission() : null, [screen]); // свіже збереження бою щоразу на титулі

  const update = (n: Campaign) => { setC(n); if (n.sandbox) setSavedSb(n); else setSaved(n); save(n); };
  const start = (d: Difficulty, sandbox = false, seed?: number) => { clearSave(sandbox); clearMission(); const n = newCampaign(d, seed, sandbox); update(n); setScreen('camp'); };
  const day = Math.floor(Date.now() / 864e5 - new Date().getTimezoneOffset() / 1440); // номер дня за місцевим часом
  const week = Math.floor((day + 3) / 7); // номер тижня (з понеділка, місцевий час)
  const daily = () => { const d = dailyCampaign(day); setC(d); launch(d, d.roster.map(s => s.id)); };
  const dRec = loadDaily();

  const launch = (c0: Campaign, deployed: number[]) => {
    if (!c0.daily) clearMission(); // місія дня не чіпає збережений бій кампанії
    const st = createMission({
        rng: c0.rng, difficulty: c0.difficulty, missionNo: c0.missionNo, objective: c0.objective, biome: c0.biome, size: c0.mapSize >= 640 && c0.missionNo === 1 && c0.objective === 'clear' && !c0.sandbox && !c0.boss ? 44 : c0.mapSize >= 640 && c0.boss ? 64 : c0.mapSize, /* навчання — мала карта, бос — звичайна більша */ loc: c0.loc !== undefined && c0.loc >= 0 ? c0.loc : c0.missionNo - 1, boss: c0.boss, risky: c0.risky, variant: c0.variant, tech: c0.tech,
        soldiers: c0.roster.filter(s => deployed.includes(s.id)),
        intro: !c0.sandbox && c0.missionNo === 1 && c0.objective === 'clear' && !c0.boss,
    });
    if (c0.rt || st.huge) rtInit(st); // квартали и огромные карты — только реальное время
    if (c0.sandbox && c0.survival && st.objective === 'defend') { st.survival = true; st.holdTurns = 9999; st.log.push('Виживання: хвилі не скінчаться — протримайся якнайдовше.'); }
    nameCommander(c0, st);
    if (st.rt && !c0.sandbox) placeTraps(st); // пастки прибульців — лише в реальному часі (там їх перевіряє крок)
    setMission({ deployed, before: structuredClone(c0), run: Date.now(), state: st });
    setScreen('mission');
  };

  if (screen === 'mission' && c && mission) {
    return (
      <Mission
        key={c.missionNo + ':' + mission.run}
        initial={mission.state}
        sandbox={!!mission.before.sandbox}
        daily={!!mission.before.daily}
        onSave={s => { if (!s.huge && !mission.before.daily) saveMission({ state: s, deployed: mission.deployed, before: mission.before }); }}
        onExit={(s, repeat) => {
          if (!mission.before.daily) clearMission();
          if (repeat) { launch(mission.before, mission.deployed); return; }
          if (mission.before.daily) { // місія дня: лише рекорд, кампанія не змінюється
            if (s.status !== 'playing' && !s.retreat) recordDaily({ day: mission.before.daily, won: s.status === 'won', alive: s.units.filter(u => u.team === 'human' && u.hp > 0).length, turns: s.turnNo });
            setMission(null); setC(saved); setScreen('menu'); return;
          }
          const n = structuredClone(c);
          finishMission(n, s, mission.deployed);
          update(n);
          setMission(null);
          setScreen('camp');
        }}
      />
    );
  }
  if (screen === 'camp' && c) {
    return <Camp key={c.missionNo + ':' + c.roster.length} c={c} onChange={update} onStart={d => launch(c, d)} onMenu={() => setScreen('menu')} />;
  }

  const diffs = Object.keys(DIFF) as Difficulty[];
  return (
    <Title
      labels={diffs.map(d => DIFF[d].label)}
      onNew={i => start(diffs[i])}
      onSandbox={() => start('normal', true)}
      daily={dRec && dRec.day === day ? `рекорд: ${dRec.won ? 'перемога' : 'поразка'}, живих ${dRec.alive}, ходів ${dRec.turns}` : 'одна місія, однакова для всіх'} onDaily={daily}
      week={week} onWeek={() => { if (!saved || saved.over || confirm('Виклик тижня замінить поточну кампанію. Почати?')) start('hard', false, (week * 2654435761) >>> 0); }}
      hasSb={!!savedSb}
      midCont={midSave && (midSave.before.sandbox ? !!savedSb : !!saved && !saved.over) ? `${midSave.before.sandbox ? 'пісочниця' : `місія ${midSave.before.missionNo}`}, хід ${midSave.state.turnNo}` : null}
      onMid={() => { if (midSave) { setC(midSave.before); if (midSave.state.rt) midSave.state.rt.paused = true; setMission({ state: midSave.state, deployed: midSave.deployed, before: midSave.before, run: Date.now() }); setScreen('mission'); } }}
      cont={saved && !saved.over ? `місія ${saved.missionNo}, бійців ${saved.roster.length}` : null}
      onCont={() => setScreen('camp')}
      sbCont={savedSb ? `місія ${savedSb.missionNo}` : null}
      onSbCont={() => { if (savedSb) { setC(savedSb); setScreen('camp'); } }}
    />
  );
}
