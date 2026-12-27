import { WarningIcon } from '@phosphor-icons/react';
import { useRef } from 'react';
import { gsap, motionAllowed, useGSAP } from '../lib/gsap';
import { Avatar } from './Avatar';
import { Chip } from './ui/Chip';

// Twelve working days. A bar starts at a day and lasts some days.
const days = ['5', '6', '7', '8', '9', '12', '13', '14', '15', '16', '19', '20'];
const tasks = [
  { name: 'Design sign-off', start: 0, length: 2, late: 0, moved: 0 },
  { name: 'Connect payments', start: 2, length: 3, late: 3, moved: 0 },
  { name: 'Test checkout', start: 5, length: 2, late: 0, moved: 3 },
  { name: 'Launch', start: 7, length: 1, late: 0, moved: 3 },
];
const percent = (count: number) => `${(count / days.length) * 100}%`;

/** The idea of Driftline, told once: a chat message, and the plan it moves.
    The page holds the end of the story, and GSAP animates towards it. */
export function DelayStory() {
  const story = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add(motionAllowed, () => {
        gsap
          .timeline({ delay: 0.5, defaults: { duration: 0.7, ease: 'power3.inOut' } })
          .from('[data-message]', { autoAlpha: 0, y: 16, scale: 0.97, duration: 0.5, ease: 'power3.out' })
          .from('[data-mark]', { backgroundSize: '0% 100%', duration: 0.5 }, '+=0.6')
          .from('[data-late]', { scaleX: 0, transformOrigin: '0 50%' }, '+=0.1')
          .from('[data-moved]', { left: (index) => percent(tasks[index + 2]!.start), stagger: 0.12 }, '<0.15')
          .from('[data-planned]', { autoAlpha: 0, stagger: 0.12, duration: 0.4 }, '<0.2')
          .from('[data-result]', { autoAlpha: 0, y: 6, duration: 0.4, ease: 'power3.out' }, '-=0.2');
      });
    },
    { scope: story },
  );

  return (
    <div ref={story} className="w-full max-w-xl">
      <div data-message className="floating relative z-10 mb-8 flex w-fit max-w-sm gap-3 rounded-2xl p-4">
        <Avatar name="Ananya" />
        <div>
          <p className="font-medium">Ananya</p>
          <p className="mt-0.5 leading-relaxed text-pretty">
            The payment keys are late.{' '}
            <span
              data-mark
              className="bg-linear-to-r from-[#f5a83c]/35 to-[#f5a83c]/35 bg-size-[100%_100%] bg-no-repeat"
            >
              I need 3 more days
            </span>{' '}
            to connect everything.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-[9.5rem_1fr] items-center">
        <span className="pb-1.5 text-xs text-muted">January</span>
        <div className="grid grid-cols-12 pb-1.5 text-center text-xs text-muted">
          {days.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        {tasks.map((task) => (
          <TaskRow key={task.name} task={task} />
        ))}
      </div>

      <div data-result className="mt-6 flex flex-wrap items-center gap-3">
        <Chip tone="late">
          <WarningIcon size={13} weight="fill" aria-hidden />3 days late
        </Chip>
        <p>Launch moves from January 14 to January 19.</p>
      </div>
    </div>
  );
}

function TaskRow({ task }: { task: (typeof tasks)[number] }) {
  const bar = 'absolute inset-y-2.5 rounded-md';
  return (
    <>
      <span className="border-t border-line py-3 whitespace-nowrap">{task.name}</span>
      <div className="relative h-full border-t border-line">
        {task.moved > 0 && (
          <span
            data-planned
            className={`${bar} border border-dashed border-field`}
            style={{ left: percent(task.start), width: percent(task.length) }}
          />
        )}
        <span
          {...(task.moved > 0 ? { 'data-moved': true } : {})}
          className={`${bar} raised-accent`}
          style={{ left: percent(task.start + task.moved), width: percent(task.length) }}
        />
        {task.late > 0 && (
          <span
            data-late
            className={`${bar} bg-[#f5a83c] shadow-[0_0_0_1px_#b8730f,inset_0_1px_0_rgb(255_255_255/0.5)]`}
            style={{ left: percent(task.start + task.length), width: percent(task.late) }}
          />
        )}
      </div>
    </>
  );
}
