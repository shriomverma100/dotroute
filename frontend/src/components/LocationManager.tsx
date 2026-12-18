import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { BuildingType, Depot, StopInput } from "../types";
import { fmtMinutes } from "../api";
import { IconPlus, IconReset, IconSnowflake } from "./Icons";
import { SHEET_EASE } from "./MotionPrimitives";

interface LocationManagerProps {
  startDepot: Depot;
  endDepot: Depot | null;
  stops: StopInput[];
  onChangeStart: (next: Depot) => void;
  onChangeEnd: (next: Depot | null) => void;
  onUpdateStop: (id: string, patch: Partial<StopInput>) => void;
  onDeleteStop: (id: string) => void;
  onAddStop: (stop: StopInput) => void;
  onResetAll: () => void;
}

export const LocationManager: React.FC<LocationManagerProps> = ({
  startDepot,
  endDepot,
  stops,
  onChangeStart,
  onChangeEnd,
  onUpdateStop,
  onDeleteStop,
  onAddStop,
  onResetAll,
}) => {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newLat, setNewLat] = useState(String((startDepot.lat + 0.012).toFixed(6)));
  const [newLng, setNewLng] = useState(String((startDepot.lng + 0.014).toFixed(6)));
  const [newDemand, setNewDemand] = useState(4);
  const [newBtype, setNewBtype] = useState<BuildingType>("commercial");
  const [newCold, setNewCold] = useState(false);

  const handleCreateStop = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(newLat);
    const lng = Number(newLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    const id = `LOC-${String(stops.length + 1).padStart(2, "0")}`;
    onAddStop({
      id,
      name: newName.trim() || `Custom Point ${stops.length + 1}`,
      zone: "Custom Coord",
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      demand: Math.max(1, Math.min(30, newDemand)),
      packages: Math.max(1, Math.min(30, newDemand)),
      weight_kg: Number((newDemand * 2.2).toFixed(1)),
      tw_early_min: 510,
      tw_late_min: 960,
      building_type: newBtype,
      floor_level: newBtype === "apartment" ? 4 : 1,
      parking_difficulty: 0.45,
      cold_chain: newCold,
      signature_required: newCold,
      priority: newCold ? "urgent" : "standard",
      required: true,
      prize: 4500,
      density: 0.65,
      base_service_min: 5,
    });
    setNewName("");
  };

  return (
    <div className="gv-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[#F2F2EC] transition-colors cursor-pointer"
      >
        <div>
          <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
            Coordinates & Waypoints · Start / End / Stops
          </div>
          <div className="mt-0.5 text-[15px] font-semibold tracking-[-0.015em] text-[#141413]">
            Location & coordinate editor ({stops.length} stops · {endDepot ? "open route A→B" : "closed loop A→A"})
          </div>
        </div>
        <span className="rounded-full bg-[#181817] px-3.5 py-1.5 font-mono-num text-[11px] font-semibold text-[#E7F72E]">
          {open ? "Collapse" : "Edit coords"}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28, ease: SHEET_EASE }}
            className="overflow-hidden border-t border-[#E3E3DC]"
          >
            <div className="p-5 space-y-5">
              {/* Start & End Depot Coordinate Editors */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-[#DCDCD4] bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#141413]">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#E7F72E] border border-[#181817]" />
                      Start Location (Origin Depot)
                    </span>
                    <span className="font-mono-num text-[10px] text-[#6E6E67]">{startDepot.id}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px]">
                    <input
                      type="text"
                      value={startDepot.name}
                      onChange={(e) => onChangeStart({ ...startDepot, name: e.target.value })}
                      placeholder="Start hub name"
                      className="rounded-xl border border-[#D4D4CC] px-3 py-1.5 focus:border-[#181817] focus:outline-none"
                    />
                    <input
                      type="number"
                      step="0.0001"
                      value={startDepot.lat}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) onChangeStart({ ...startDepot, lat: v });
                      }}
                      placeholder="Latitude"
                      className="rounded-xl border border-[#D4D4CC] px-3 py-1.5 font-mono-num focus:border-[#181817] focus:outline-none"
                    />
                    <input
                      type="number"
                      step="0.0001"
                      value={startDepot.lng}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) onChangeStart({ ...startDepot, lng: v });
                      }}
                      placeholder="Longitude"
                      className="rounded-xl border border-[#D4D4CC] px-3 py-1.5 font-mono-num focus:border-[#181817] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-[#DCDCD4] bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#141413]">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#38BDF8] border border-[#181817]" />
                      End Location (Destination Hub)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (endDepot) onChangeEnd(null);
                        else
                          onChangeEnd({
                            id: "D-END",
                            name: `${startDepot.name} (End Terminal)`,
                            zone: "Destination",
                            lat: Number((startDepot.lat + 0.022).toFixed(6)),
                            lng: Number((startDepot.lng + 0.026).toFixed(6)),
                            tw_early_min: 480,
                            tw_late_min: 1140,
                          });
                      }}
                      className={`rounded-full px-3 py-1 font-mono-num text-[10px] font-semibold cursor-pointer ${
                        endDepot ? "bg-[#181817] text-[#38BDF8]" : "bg-[#EFEFEA] text-[#4E4E49]"
                      }`}
                    >
                      {endDepot ? "Custom End Active (Reset A→A)" : "Set Custom End (Open Route)"}
                    </button>
                  </div>

                  {endDepot ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px]">
                      <input
                        type="text"
                        value={endDepot.name}
                        onChange={(e) => onChangeEnd({ ...endDepot, name: e.target.value })}
                        placeholder="End hub name"
                        className="rounded-xl border border-[#D4D4CC] px-3 py-1.5 focus:border-[#181817] focus:outline-none"
                      />
                      <input
                        type="number"
                        step="0.0001"
                        value={endDepot.lat}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) onChangeEnd({ ...endDepot, lat: v });
                        }}
                        placeholder="Latitude"
                        className="rounded-xl border border-[#D4D4CC] px-3 py-1.5 font-mono-num focus:border-[#181817] focus:outline-none"
                      />
                      <input
                        type="number"
                        step="0.0001"
                        value={endDepot.lng}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) onChangeEnd({ ...endDepot, lng: v });
                        }}
                        placeholder="Longitude"
                        className="rounded-xl border border-[#D4D4CC] px-3 py-1.5 font-mono-num focus:border-[#181817] focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="text-[12px] text-[#6E6E67] py-1">
                      All vehicles return to the Start Hub ({startDepot.lat.toFixed(4)}, {startDepot.lng.toFixed(4)}). Toggle above to route vehicles from A to a separate terminal B.
                    </div>
                  )}
                </div>
              </div>

              {/* Add New Stop Coordinate Row */}
              <form onSubmit={handleCreateStop} className="rounded-2xl bg-[#EFEFEA] p-3.5 flex flex-wrap items-center gap-2 text-[12px]">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="New stop name"
                  className="flex-1 min-w-[140px] rounded-xl border border-[#D4D4CC] bg-white px-3 py-1.5 focus:border-[#181817] focus:outline-none"
                />
                <input
                  type="number"
                  step="0.0001"
                  value={newLat}
                  onChange={(e) => setNewLat(e.target.value)}
                  placeholder="Lat"
                  className="w-28 rounded-xl border border-[#D4D4CC] bg-white px-3 py-1.5 font-mono-num"
                />
                <input
                  type="number"
                  step="0.0001"
                  value={newLng}
                  onChange={(e) => setNewLng(e.target.value)}
                  placeholder="Lng"
                  className="w-28 rounded-xl border border-[#D4D4CC] bg-white px-3 py-1.5 font-mono-num"
                />
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={newDemand}
                  onChange={(e) => setNewDemand(Number(e.target.value) || 1)}
                  className="w-16 rounded-xl border border-[#D4D4CC] bg-white px-2.5 py-1.5 font-mono-num"
                  title="Parcel demand"
                />
                <select
                  value={newBtype}
                  onChange={(e) => setNewBtype(e.target.value as BuildingType)}
                  className="rounded-xl border border-[#D4D4CC] bg-white px-2.5 py-1.5"
                >
                  <option value="commercial">Commercial</option>
                  <option value="apartment">Apartment</option>
                  <option value="hospital">Hospital</option>
                  <option value="warehouse">Warehouse</option>
                  <option value="house">House</option>
                  <option value="locker">Locker</option>
                </select>
                <button
                  type="button"
                  onClick={() => setNewCold((v) => !v)}
                  className={`rounded-xl border px-2.5 py-1.5 flex items-center gap-1 cursor-pointer ${
                    newCold ? "border-[#181817] bg-[#181817] text-[#38BDF8]" : "border-[#D4D4CC] bg-white text-[#5C5C57]"
                  }`}
                >
                  <IconSnowflake size={12} /> Cold
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-full bg-[#E7F72E] px-4 py-1.5 font-semibold text-[#141413] hover:bg-[#DCF01D] cursor-pointer"
                >
                  <IconPlus size={12} /> Add Stop
                </button>
                <button
                  type="button"
                  onClick={onResetAll}
                  className="inline-flex items-center gap-1 rounded-full border border-[#D4D4CC] bg-white px-3 py-1.5 text-[#5C5C57] hover:border-[#181817] cursor-pointer"
                >
                  <IconReset size={12} /> Reset
                </button>
              </form>

              {/* Full Inline Stop Coordinates Table */}
              <div className="max-h-[300px] overflow-auto rounded-2xl border border-[#DCDCD4] bg-white">
                <table className="w-full min-w-[780px] border-collapse text-left text-[12px]">
                  <thead className="sticky top-0 bg-[#F4F4EF] border-b border-[#E3E3DC] font-mono-num text-[10px] uppercase tracking-[0.06em] text-[#6E6E67]">
                    <tr>
                      <th className="py-2.5 pl-4 pr-2">ID</th>
                      <th className="py-2.5 px-2">Stop Name</th>
                      <th className="py-2.5 px-2">Latitude</th>
                      <th className="py-2.5 px-2">Longitude</th>
                      <th className="py-2.5 px-2">Qty</th>
                      <th className="py-2.5 px-2">Window</th>
                      <th className="py-2.5 px-2">Cold</th>
                      <th className="py-2.5 pl-2 pr-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stops.map((st) => (
                      <tr key={st.id} className="border-b border-[#F0F0E9] last:border-b-0">
                        <td className="py-2 pl-4 pr-2 font-mono-num text-[11px] font-semibold text-[#5C5C57]">{st.id}</td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={st.name}
                            onChange={(e) => onUpdateStop(st.id, { name: e.target.value })}
                            className="w-full rounded-lg border border-transparent hover:border-[#D4D4CC] focus:border-[#181817] px-2 py-1 focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.0001"
                            value={st.lat}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v)) onUpdateStop(st.id, { lat: v });
                            }}
                            className="w-24 rounded-lg border border-[#E6E6DE] px-2 py-1 font-mono-num text-[11px]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.0001"
                            value={st.lng}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v)) onUpdateStop(st.id, { lng: v });
                            }}
                            className="w-24 rounded-lg border border-[#E6E6DE] px-2 py-1 font-mono-num text-[11px]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={st.demand}
                            onChange={(e) => {
                              const q = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                              onUpdateStop(st.id, { demand: q, packages: q });
                            }}
                            className="w-12 rounded-lg border border-[#E6E6DE] px-2 py-1 font-mono-num text-[11px]"
                          />
                        </td>
                        <td className="py-2 px-2 font-mono-num text-[10.5px] text-[#5C5C57]">
                          {fmtMinutes(st.tw_early_min)}–{fmtMinutes(st.tw_late_min)}
                        </td>
                        <td className="py-2 px-2">
                          <button
                            type="button"
                            onClick={() => onUpdateStop(st.id, { cold_chain: !st.cold_chain })}
                            className={`rounded-full px-2 py-0.5 font-mono-num text-[9.5px] cursor-pointer ${
                              st.cold_chain ? "bg-[#181817] text-[#38BDF8]" : "bg-[#EFEFEA] text-[#7A7A72]"
                            }`}
                          >
                            {st.cold_chain ? "YES" : "NO"}
                          </button>
                        </td>
                        <td className="py-2 pl-2 pr-4 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteStop(st.id)}
                            className="font-mono-num text-[10.5px] text-[#D71921] hover:underline cursor-pointer"
                          >
                            remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
