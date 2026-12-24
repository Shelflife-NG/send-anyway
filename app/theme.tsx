"use client";
import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "@phosphor-icons/react";

export type ThemeChoice = "system" | "light" | "dark";

function applyTheme(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themeChoice = choice;
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  useEffect(() => {
    const saved = localStorage.getItem("anyway-theme");
    const next: ThemeChoice = saved === "light" || saved === "dark" ? saved : "system";
    setChoice(next);
    applyTheme(next);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const syncSystem = () => {
      if ((localStorage.getItem("anyway-theme") || "system") === "system") applyTheme("system");
    };
    const syncChoice = () => {
      const value = localStorage.getItem("anyway-theme");
      const nextChoice: ThemeChoice = value === "light" || value === "dark" ? value : "system";
      setChoice(nextChoice);
      applyTheme(nextChoice);
    };
    media.addEventListener("change", syncSystem);
    window.addEventListener("anyway-theme", syncChoice);
    return () => {
      media.removeEventListener("change", syncSystem);
      window.removeEventListener("anyway-theme", syncChoice);
    };
  }, []);
  function choose(next: ThemeChoice) {
    setChoice(next);
    localStorage.setItem("anyway-theme", next);
    applyTheme(next);
    window.dispatchEvent(new Event("anyway-theme"));
  }
  return { choice, choose };
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { choice, choose } = useTheme();
  const options = [
    { id: "system" as const, name: "System", icon: Monitor },
    { id: "light" as const, name: "Light", icon: Sun },
    { id: "dark" as const, name: "Dark", icon: Moon },
  ];
  if (compact) {
    const current = options.find((option) => option.id === choice) || options[0];
    const Icon = current.icon;
    const next = options[(options.findIndex((option) => option.id === choice) + 1) % options.length];
    return (
      <button type="button" className="theme-cycle" onClick={() => choose(next.id)} aria-label={`Appearance: ${current.name}. Tap for ${next.name}.`} title={`Appearance: ${current.name}`}>
        <Icon size={18} weight="bold" /><span>{current.name}</span>
      </button>
    );
  }
  return (
    <div className="theme-toggle" role="group" aria-label="Appearance">
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <button key={option.id} type="button" className={choice === option.id ? "on" : ""} onClick={() => choose(option.id)} aria-pressed={choice === option.id}>
            <Icon size={17} weight="bold" />{option.name}
          </button>
        );
      })}
    </div>
  );
}
