// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StartScreen } from '../home/StartScreen';
import { RepairPage } from './RepairPage';

// D101 HR01 Claude-authored builder checks: the fourth start-screen card and the empty Home repair check page.
afterEach(() => { cleanup(); localStorage.clear(); });

it('the start screen offers four sections and the Home repair check card opens "repair" (a small honest note about AI included)', () => {
  const open = vi.fn();
  render(<StartScreen onOpen={open} />);
  expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['Room Visualizer', 'AI Redesign', 'Home repair check', 'Home Planner']);
  const card = document.querySelector('[data-choice="repair"]') as HTMLElement;
  expect(within(card).getByText(/AI can be wrong/)).toBeTruthy();
  fireEvent.click(within(card).getByRole('button', { name: 'Open Home repair check' }));
  expect(open).toHaveBeenCalledWith('repair');
});

it('the page has a Home button, four named steps and an empty "My checks" area, and sends nothing', () => {
  const home = vi.fn(), fetchSpy = vi.spyOn(globalThis, 'fetch');
  render(<RepairPage onHome={home} />);
  expect(screen.getByRole('heading', { level: 1, name: 'Home repair check' })).toBeTruthy();
  const list = screen.getByRole('list', { name: 'Steps' });
  expect(within(list).getAllByRole('listitem').map(li => li.textContent)).toEqual(['Photos', 'Details', 'Check', 'Report']);
  expect(screen.getByRole('heading', { level: 2, name: 'My checks' })).toBeTruthy();
  expect(screen.getByText(/No checks yet/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back to the start screen' }));
  expect(home).toHaveBeenCalledOnce();
  expect(fetchSpy).not.toHaveBeenCalled();
});
