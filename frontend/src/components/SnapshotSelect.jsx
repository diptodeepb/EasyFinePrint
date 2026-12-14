import React, { useMemo } from "react";
import Select, { components } from "react-select";
import { Check, ChevronDown, History } from "lucide-react";
import { formatLocalDate } from "../lib/dateUtils";

const DropdownIndicator = (props) => {
  const { selectProps } = props;
  return (
    <components.DropdownIndicator {...props}>
      <ChevronDown
        className={`w-3.5 h-3.5 text-[#1c1917] dark:text-[#1c1917] transition-transform duration-150 ${
          selectProps.menuIsOpen ? "rotate-180" : ""
        }`}
      />
    </components.DropdownIndicator>
  );
};

const ClearIndicator = () => null;
const IndicatorSeparator = () => null;

const SELECT_COMPONENTS = {
  DropdownIndicator,
  ClearIndicator,
  IndicatorSeparator,
};

const SELECT_STYLES = {
  menuPortal: (base) => ({
    ...base,
    zIndex: 90,
    width: "max-content",
    minWidth: base.width,
    maxWidth: "calc(100vw - 1.5rem)",
  }),
  control: (base) => ({
    ...base,
    minHeight: undefined,
  }),
  menu: (base) => ({
    ...base,
    width: "max-content",
    minWidth: "100%",
    maxWidth: "calc(100vw - 1.5rem)",
  }),
};

const SELECT_CLASS_NAMES = {
  container: () => "w-full sm:w-auto min-w-0 max-w-full",
  control: ({ isFocused, isDisabled }) =>
    [
      "w-full min-h-[42px] sm:min-h-[34px] px-2.5 py-1.5 sm:py-1 rounded-lg",
      "bg-[#fffdf8] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black",
      "text-[#1c1917] dark:text-[#1c1917] font-mono text-xs sm:text-[11px]",
      "cursor-pointer flex items-center justify-between gap-2 input-3d transition-all",
      isFocused ? "ring-1 ring-black/25 dark:ring-black/25" : "",
      isDisabled ? "opacity-50 cursor-not-allowed" : "",
    ]
      .filter(Boolean)
      .join(" "),
  valueContainer: () =>
    "flex items-center gap-1.5 min-w-0 flex-1 p-0",
  singleValue: () =>
    "min-w-0 m-0 text-[#1c1917] dark:text-[#1c1917] font-mono text-xs sm:text-[11px] whitespace-normal",
  indicatorsContainer: () => "flex items-center shrink-0 pl-1",
  dropdownIndicator: () => "flex items-center justify-center p-0",
  menu: () =>
    [
      "mt-1.5 rounded-xl bg-[#faf5ec] dark:bg-[#e8dfd0]",
      "border border-[#1c1917] dark:border-black",
      "shadow-[4px_4px_0_0_#1c1917] dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b]",
      "p-1 font-mono text-xs sm:text-[11px] overflow-hidden",
    ].join(" "),
  menuList: () =>
    "max-h-[260px] overflow-y-auto space-y-0.5 overscroll-contain py-0.5",
  option: ({ isSelected, isFocused }) =>
    [
      "w-full flex items-center justify-between gap-3 px-2.5 py-2.5 sm:py-2 rounded-lg",
      "cursor-pointer transition-colors text-left min-h-[42px] sm:min-h-0",
      isSelected
        ? "bg-[#1c1917] text-[#faf5ec] dark:bg-zinc-950 dark:text-[#faf5ec] font-semibold border border-transparent"
        : isFocused
          ? "bg-[#e8dfd0] text-[#1c1917] dark:bg-[#f5eedf] dark:text-black"
          : "text-[#1c1917] dark:text-[#1c1917]",
    ].join(" "),
};

/**
 * Responsive light/dark-themed snapshot version selector backed by react-select.
 */
export default function SnapshotSelect({
  snapshots = [],
  value,
  onChange,
  disabled = false,
}) {
  const options = useMemo(
    () =>
      snapshots.map((s) => ({
        value: s.id,
        version: s.version,
        isLatest: Boolean(s.is_latest),
        dateLabel: formatLocalDate(s.checked_at),
        label: `v${s.version} · ${formatLocalDate(s.checked_at)}`,
      })),
    [snapshots],
  );

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  );

  const formatOptionLabel = (option, { context }) => {
    if (context === "value") {
      return (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 leading-snug">
          <History className="w-3.5 h-3.5 shrink-0 text-[#1c1917] dark:text-[#1c1917]" />
          <span className="font-semibold shrink-0">v{option.version}</span>
          <span className="text-[#443e35] dark:text-[#443e35] whitespace-normal sm:whitespace-nowrap">
            &middot; {option.dateLabel}
          </span>
        </div>
      );
    }

    const isSelected = option.value === value;
    return (
      <div className="flex items-center justify-between gap-3 w-full min-w-0">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 leading-snug">
          <span className="font-semibold shrink-0">v{option.version}</span>
          <span
            className={`whitespace-normal sm:whitespace-nowrap ${
              isSelected
                ? "text-[#e5ddcf] dark:text-[#d5cbba]"
                : "text-[#5c5549] dark:text-[#443e35]"
            }`}
          >
            &middot; {option.dateLabel}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {option.isLatest && (
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-medium border shrink-0 ${
                isSelected
                  ? "bg-[#faf5ec]/15 border-[#efe6d5]/50 text-[#faf5ec]"
                  : "bg-[#e8dfd0] border-[#1c1917]/50 text-[#1c1917] dark:bg-[#dad0be] dark:border-black dark:text-[#1c1917]"
              }`}
            >
              Latest
            </span>
          )}
          {isSelected && (
            <Check className="w-3.5 h-3.5 text-[#faf5ec] shrink-0" />
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full sm:w-auto min-w-0 max-w-full" data-no-bg-shock>
      <Select
        inputId="snapshot-version-select"
        aria-label="Select snapshot version"
        unstyled
        isSearchable={false}
        isDisabled={disabled}
        options={options}
        value={selectedOption}
        onChange={(opt) => onChange?.(opt?.value || "")}
        formatOptionLabel={formatOptionLabel}
        components={SELECT_COMPONENTS}
        classNames={SELECT_CLASS_NAMES}
        styles={SELECT_STYLES}
        menuPortalTarget={typeof document !== "undefined" ? document.body : null}
        menuPosition="fixed"
        menuPlacement="auto"
        closeMenuOnScroll={(e) => {
          if (!e?.target || e.target === document) return true;
          return !(
            e.target instanceof Element && e.target.closest('[role="listbox"]')
          );
        }}
      />
    </div>
  );
}
