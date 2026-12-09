'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, Coins, Megaphone, Repeat, Sprout } from '../Icons';
import { scrollState } from '../scene/scrollState';
import { StaticValley } from '../scene/StaticValley';
import { callerPercent, opsPercent, site } from '@/lib/site';

const ValleyCanvas = dynamic(() => import('../scene/ValleyCanvas'), { ssr: false });

const STRIP = [
  { icon: Megaphone, title: 'Call It', text: 'Publish your callout.' },
  { icon: Sprout, title: 'Grow', text: 'Reach more traders.' },
  { icon: Coins, title: 'Earn', text: 'Receive a share of fees.' },
  { icon: Repeat, title: 'Repeat', text: 'Stay eligible for future rounds.' },
];

const STEPS = [
  { n: '01', title: 'Hold', text: `Hold the minimum required amount of $${site.ticker}: ${site.minHolding.toLocaleString('en-US')} tokens.` },
  { n: '02', title: 'Call', text: "Publish a callout on the token's Pump.fun page using the same wallet." },
  { n: '03', title: 'Earn', text: 'Remain eligible and receive a proportional share of available creator rewards.' },
];

const REWARD_FACTS = [
  { title: 'Paid in SOL', text: 'Rewards arrive as SOL, straight to the wallet that made the callout.' },
  { title: `Every ${site.roundMinutes} minutes`, text: 'Creator rewards are claimed and shared on a fixed schedule of rounds.' },
  { title: 'Weighted by views', text: 'Your share of a round is your eligible callout views over all eligible views.' },
  { title: 'Verifiable on chain', text: 'Every payment is a public transaction you can open on Solscan.' },
];

/**
 * The scroll journey. One pinned stage holds the valley; the HTML scenes scroll over it and the
 * camera position is a pure function of how far the visitor has scrolled, so it runs both ways.
 */
export function Journey({ live }: { live: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: root.current,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate(self) {
          scrollState.progress = self.progress;
          // The valley dissolves into the dashboard's navy over the last stretch.
          if (veil.current) veil.current.style.opacity = String(gsap.utils.clamp(0, 1, (self.progress - 0.87) / 0.12));
        },
        onToggle: (self) => setActive(self.isActive || self.progress < 1),
        onLeave: () => setActive(false),
        onEnterBack: () => setActive(true),
      });
      gsap.utils.toArray<HTMLElement>('[data-scene]').forEach((el) => {
        ScrollTrigger.create({
          trigger: el,
          start: el.dataset.scene === 'hero' ? 'top top' : 'top 65%',
          end: el.dataset.scene === 'hero' ? 'bottom top' : 'bottom bottom',
          onUpdate: (self) => el.style.setProperty('--p', self.progress.toFixed(4)),
          onRefresh: (self) => el.style.setProperty('--p', self.progress.toFixed(4)),
        });
      });
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} className="relative">
      {/* Stage */}
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-navy">
        <StaticValley />
        <div className={`absolute inset-0 transition-opacity duration-[1400ms] ease-out ${ready ? 'opacity-100' : 'opacity-0'}`}>
          <ValleyCanvas active={active} onReady={() => setReady(true)} />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(7,18,30,0.72)_0%,rgba(7,18,30,0.35)_55%,rgba(7,18,30,0)_80%)] md:bg-[linear-gradient(90deg,rgba(7,18,30,0.78)_0%,rgba(7,18,30,0.42)_34%,rgba(7,18,30,0)_62%)]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%] bg-[linear-gradient(0deg,rgba(7,18,30,0.86)_0%,rgba(7,18,30,0)_100%)]" />
        <div ref={veil} className="pointer-events-none absolute inset-0 bg-navy opacity-0" />
      </div>

      <div className="relative -mt-[100svh]">
        {/* Scene 1: the overlook */}
        <section data-scene="hero" className="relative h-[100svh]" aria-labelledby="hero-title">
          <div className="hero-fade mx-auto flex h-full max-w-[1480px] flex-col px-5 pt-[104px] sm:px-8 lg:px-14 lg:pt-[150px]">
            <div className="on-valley max-w-[720px]">
              <h1 id="hero-title" className="text-[clamp(3.25rem,9.4vw,6rem)] font-semibold leading-[0.96] tracking-[-0.035em]">
                <span className="block text-white">Every call</span>
                <span className="block text-green">counts.</span>
              </h1>
              <p className="mt-7 max-w-[34ch] text-[clamp(1.1rem,2.1vw,1.5rem)] leading-snug text-muted">
                A reward layer for Pump.fun callers. Earn a share of creator fees from eligible callouts.
              </p>
              <div className="mt-9 flex flex-wrap gap-4">
                <Link href="/app" className="btn btn-primary">Launch App <ArrowRight /></Link>
                <a href="#how-it-works" className="btn btn-ghost">How It Works</a>
              </div>
            </div>

            <ol className="mt-auto grid grid-cols-2 gap-y-6 pb-7 sm:pb-9 lg:grid-cols-4" aria-label="How CallPay works, in four steps">
              {STRIP.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className={`flex items-start gap-3.5 pr-4 lg:px-8 ${i > 0 ? 'lg:border-l lg:border-white/15' : 'lg:pl-0'} ${i % 2 ? 'border-l border-white/15 pl-4 lg:pl-8' : ''}`}>
                  <Icon className="mt-0.5 shrink-0 text-green" />
                  <div>
                    <p className="text-[1.05rem] font-medium text-white">{title}</p>
                    <p className="mt-0.5 text-[0.93rem] leading-snug text-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Scene 2: down to the water */}
        <section id="how-it-works" data-scene="how" className="relative h-[250svh] scroll-mt-0 md:h-[300svh]" aria-labelledby="how-title">
          <div className="sticky top-0 flex h-[100svh] items-center">
            <div className="scene-out mx-auto grid w-full max-w-[1480px] gap-10 px-5 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-20 lg:px-14">
              <div className="on-valley reveal self-center" style={{ ['--at' as string]: 0.06 }}>
                <h2 id="how-title" className="text-[clamp(2.4rem,6vw,4.5rem)] font-semibold leading-[1] tracking-[-0.03em] text-white">
                  From callout to rewards.
                </h2>
                <p className="mt-5 max-w-[36ch] text-[clamp(1.05rem,1.6vw,1.3rem)] leading-snug text-muted">
                  Three things decide whether a round pays you. All of them are checked on chain or on Pump.fun, not by hand.
                </p>
              </div>
              <ol className="relative self-center lg:justify-self-end">
                <span aria-hidden="true" className="absolute bottom-3 left-[5px] top-3 w-px bg-white/20" />
                <span aria-hidden="true" className="absolute left-[5px] top-3 w-px origin-top bg-green" style={{ height: 'calc(100% - 24px)', transform: 'scaleY(clamp(0, (var(--p, 0) - 0.2) * 2.1, 1))' }} />
                {STEPS.map((s, i) => (
                  <li key={s.n} className="on-valley reveal relative max-w-[440px] pb-9 pl-10 last:pb-0 sm:pb-12" style={{ ['--at' as string]: 0.2 + i * 0.16 }}>
                    <span aria-hidden="true" className="absolute left-0 top-[0.7rem] h-[11px] w-[11px] rounded-full bg-green shadow-[0_0_0_5px_rgba(7,18,30,0.7)]" />
                    <h3 className="flex items-baseline gap-3 text-[clamp(1.5rem,2.6vw,2rem)] font-medium tracking-[-0.02em] text-white">
                      <span className="tabular text-[0.62em] font-normal text-green">{s.n}</span>
                      {s.title}
                    </h3>
                    <p className="mt-2 text-[1.05rem] leading-relaxed text-[#c5cfda]">{s.text}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Scene 3: upstream */}
        <section id="rewards" data-scene="rewards" className="relative h-[240svh] md:h-[270svh]" aria-labelledby="rewards-title">
          <div className="sticky top-0 flex h-[100svh] items-start pt-[92px] md:items-center md:pt-[72px]">
            <div className="scene-out mx-auto w-full max-w-[1480px] px-5 sm:px-8 lg:px-14">
              <h2 id="rewards-title" className="on-valley reveal max-w-[14ch] text-[clamp(2.4rem,6vw,4.5rem)] font-semibold leading-[1] tracking-[-0.03em] text-white" style={{ ['--at' as string]: 0.06 }}>
                Your callouts. Your rewards.
              </h2>

              <div className="reveal mt-6 max-w-[760px] sm:mt-10" style={{ ['--at' as string]: 0.2 }}>
                <Split />
              </div>

              <dl className="mt-6 grid max-w-[900px] grid-cols-2 gap-x-5 gap-y-4 sm:mt-10 sm:gap-x-12 sm:gap-y-5">
                {REWARD_FACTS.map((f, i) => (
                  <div key={f.title} className="on-valley reveal border-t border-white/20 pt-3.5" style={{ ['--at' as string]: 0.34 + i * 0.07 }}>
                    <dt className="text-[0.98rem] font-medium text-white sm:text-[1.08rem]">{f.title}</dt>
                    <dd className="mt-1 text-[0.86rem] leading-snug text-[#c5cfda] sm:text-[0.97rem]">{f.text}</dd>
                  </div>
                ))}
              </dl>
              {!live && (
                <p className="on-valley reveal mt-5 max-w-[62ch] text-[0.86rem] text-[#c5cfda] sm:mt-6 sm:text-[0.9rem]" style={{ ['--at' as string]: 0.62 }}>
                  These are the planned rules. Distributions begin once the reward engine has been verified and switched on. <Link href="/rules" className="text-white underline decoration-white/40 hover:decoration-green">Read the full rules</Link>.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Scene 4: the valley gives way to the dashboard */}
        <div className="h-[70svh]" aria-hidden="true" />
      </div>
    </div>
  );
}

/** Where each claim goes: one stream, divided. Widths are the real proportions. */
function Split() {
  return (
    <figure aria-label={`${callerPercent}% of claimed creator rewards go to eligible callers, ${opsPercent}% to platform operations`}>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-navy/60 ring-1 ring-white/15">
        <div className="h-full origin-left bg-green" style={{ width: `${callerPercent}%`, transform: 'scaleX(clamp(0, (var(--p, 1) - 0.22) * 4, 1))' }} />
        <div className="h-full bg-white/30" style={{ width: `${opsPercent}%` }} />
      </div>
      <figcaption className="on-valley mt-4 flex items-end justify-between gap-6">
        <div>
          <p className="tabular text-[clamp(2.6rem,6vw,4.25rem)] font-semibold leading-none tracking-[-0.03em] text-green">{callerPercent}%</p>
          <p className="mt-1.5 text-[1.05rem] text-white">Eligible callers</p>
        </div>
        <div className="text-right">
          <p className="tabular text-[clamp(1.5rem,3vw,2.1rem)] font-medium leading-none tracking-[-0.02em] text-white">{opsPercent}%</p>
          <p className="mt-1.5 text-[1.05rem] text-muted">Platform operations</p>
        </div>
      </figcaption>
    </figure>
  );
}
