"""
Bhagyarekha — 120-Year Vedic Life Trajectory Time-Series FastAPI Router
======================================================================
Computes 12 Bhava (House H1–H12) strength curves across a 120-year Vimshottari
Dasha timeline using complete Brihat Parashara Hora Shastra (BPHS Ch. 27)
Shadbala mathematics:
  - Sthana Bala: Uchcha + Saptavargaja (D1,D2,D3,D7,D9,D12,D30 w/ Panchadha Maitri) + Ojayugma + Kendradi + Drekkana
  - Dig Bala: Exact angular distance from zero-strength Bhava cusp (Asc/MC/Desc/IC)
  - Kala Bala: Natonnata + Paksha + Tribhaga + Abda/Masa/Vara/Hora + Ayana + Yuddha
  - Cheshta Bala: Surya Siddhanta Chesta Kendra (Sun = Ayana, Moon = Paksha)
  - Naisargika Bala: 60 / 7 * k natural hierarchy
  - Drik Bala: Continuous BPHS aspect curve + Mars(4/8), Jupiter(5/9), Saturn(3/10) special Drishtis
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Literal, Optional, Tuple

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/bhagyarekha", tags=["Bhagyarekha"])

# ---------------------------------------------------------------------------
# Classical BPHS Constants
# ---------------------------------------------------------------------------

SECONDS_PER_YEAR: float = 365.25 * 86400.0
TOTAL_CYCLE_YEARS: int = 120
OBLIQUITY_DEG: float = 23.439291

PlanetId = Literal[
    "sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn", "rahu", "ketu"
]
SevenPlanetId = Literal["sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn"]

SEVEN_GRAHAS: List[SevenPlanetId] = [
    "sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn"
]

DASHA_ORDER: List[Tuple[str, PlanetId, int]] = [
    ("Ke", "ketu", 7),
    ("Ve", "venus", 20),
    ("Su", "sun", 6),
    ("Mo", "moon", 10),
    ("Ma", "mars", 7),
    ("Ra", "rahu", 18),
    ("Ju", "jupiter", 16),
    ("Sa", "saturn", 19),
    ("Me", "mercury", 17),
]

CODE_TO_PLANET: Dict[str, PlanetId] = {code: pid for code, pid, _ in DASHA_ORDER}

# BPHS Chapter 27 Minimum Required Strength in Virupas (1 Rupa = 60 Virupas)
BPHS_MIN_VIRUPAS: Dict[str, float] = {
    "sun": 390.0,      # 6.5 Rupas
    "moon": 360.0,     # 6.0 Rupas
    "mars": 300.0,     # 5.0 Rupas
    "mercury": 420.0,  # 7.0 Rupas
    "jupiter": 390.0,  # 6.5 Rupas
    "venus": 330.0,    # 5.5 Rupas
    "saturn": 300.0,   # 5.0 Rupas
    "rahu": 330.0,
    "ketu": 330.0,
}

# Exact Naisargika Bala = (60 / 7) * k for k = 7..1
NAISARGIKA_BALA: Dict[SevenPlanetId, float] = {
    "sun": 60.0,
    "moon": 51.4286,
    "venus": 42.8571,
    "jupiter": 34.2857,
    "mercury": 25.7143,
    "mars": 17.1429,
    "saturn": 8.5714,
}

# Deep Exaltation Sidereal Longitudes (0-360)
EXALTATION_DEG: Dict[str, float] = {
    "sun": 10.0,
    "moon": 33.0,
    "mars": 298.0,
    "mercury": 165.0,
    "jupiter": 95.0,
    "venus": 357.0,
    "saturn": 200.0,
    "rahu": 45.0,
    "ketu": 225.0,
}

# Moolatrikona sign (0-indexed 0..11) and degree range inside sign
MOOLATRIKONA_SPAN: Dict[SevenPlanetId, Tuple[int, float, float]] = {
    "sun": (4, 0.0, 20.0),
    "moon": (1, 3.0, 30.0),
    "mars": (0, 0.0, 12.0),
    "mercury": (5, 15.0, 20.0),
    "jupiter": (8, 0.0, 10.0),
    "venus": (6, 0.0, 15.0),
    "saturn": (10, 0.0, 20.0),
}

OWN_SIGNS: Dict[SevenPlanetId, List[int]] = {
    "sun": [4],
    "moon": [3],
    "mars": [0, 7],
    "mercury": [2, 5],
    "jupiter": [8, 11],
    "venus": [1, 6],
    "saturn": [9, 10],
}

SIGN_LORDS_ZERO: List[SevenPlanetId] = [
    "mars", "venus", "mercury", "moon", "sun", "mercury",
    "venus", "mars", "jupiter", "saturn", "saturn", "jupiter",
]

# BPHS Naisargika Maitri: +1 Friend, 0 Neutral, -1 Enemy
NAISARGIKA_MAITRI: Dict[SevenPlanetId, Dict[SevenPlanetId, int]] = {
    "sun": {"sun": 1, "moon": 1, "mars": 1, "mercury": 0, "jupiter": 1, "venus": -1, "saturn": -1},
    "moon": {"sun": 1, "moon": 1, "mars": 0, "mercury": 1, "jupiter": 0, "venus": 0, "saturn": 0},
    "mars": {"sun": 1, "moon": 1, "mars": 1, "mercury": -1, "jupiter": 1, "venus": 0, "saturn": 0},
    "mercury": {"sun": 1, "moon": -1, "mars": 0, "mercury": 1, "jupiter": 0, "venus": 1, "saturn": 0},
    "jupiter": {"sun": 1, "moon": 1, "mars": 1, "mercury": -1, "jupiter": 1, "venus": -1, "saturn": 0},
    "venus": {"sun": -1, "moon": -1, "mars": 0, "mercury": 1, "jupiter": 0, "venus": 1, "saturn": 1},
    "saturn": {"sun": -1, "moon": -1, "mars": -1, "mercury": 1, "jupiter": 0, "venus": 1, "saturn": 1},
}

WEEKDAY_LORDS: List[SevenPlanetId] = ["sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn"]
HORA_CYCLE: List[SevenPlanetId] = ["sun", "venus", "mercury", "moon", "saturn", "jupiter", "mars"]

RASHI_NAMES: List[str] = [
    "Mesha", "Vrishabha", "Mithuna", "Karka", "Simha", "Kanya",
    "Tula", "Vrishchika", "Dhanu", "Makara", "Kumbha", "Meena",
]

KARAKA_HOUSES: Dict[str, List[int]] = {
    "sun": [1, 9, 10],
    "moon": [4, 2],
    "mars": [3, 6, 10],
    "mercury": [2, 4, 10],
    "jupiter": [2, 5, 9, 11],
    "venus": [7, 4, 12],
    "saturn": [8, 10, 11],
    "rahu": [11, 8, 6],
    "ketu": [12, 9, 8],
}

BHAVA_NAMES: Dict[int, str] = {
    1: "Tanu (Self & Vitality)",
    2: "Dhana (Wealth & Speech)",
    3: "Sahaja (Courage & Effort)",
    4: "Sukha (Home & Peace)",
    5: "Putra (Intellect & Legacy)",
    6: "Ari (Health & Victory)",
    7: "Yuvati (Partnership)",
    8: "Randhra (Transformation)",
    9: "Dharma (Fortune & Grace)",
    10: "Karma (Career & Status)",
    11: "Labha (Gains & Networks)",
    12: "Vyaya (Moksha & Foreign)",
}


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class PlanetPositionInput(BaseModel):
    id: PlanetId
    current_degree: float = Field(..., ge=0.0, lt=360.0)
    is_retrograde: bool = False


class ShadbalaInput(BaseModel):
    planet: PlanetId
    actual_virupas: float = Field(..., gt=0.0)
    bphs_required_virupas: Optional[float] = None


class DashaIntervalInput(BaseModel):
    level: Literal["MD", "AD", "PD"]
    planet_code: str
    start_ts: float
    end_ts: float


class BhagyarekhaRequest(BaseModel):
    seeker_name: str = "Cosmic Seeker"
    birth_date: str = Field(..., description="YYYY-MM-DD")
    birth_time: str = Field("08:30", description="HH:MM")
    latitude: float = 18.97
    longitude: float = 72.83
    ascendant_degree: float = Field(..., ge=0.0, lt=360.0)
    planets: List[PlanetPositionInput]
    shadbala_scores: Optional[List[ShadbalaInput]] = None
    dasha_intervals: Optional[List[DashaIntervalInput]] = None
    window_start_year: float = Field(0.0, ge=0.0, le=120.0)
    window_end_year: float = Field(120.0, ge=0.5, le=120.0)
    sample_count: int = Field(320, ge=60, le=720)


class ShadbalaSummary(BaseModel):
    planet: PlanetId
    sthana_bala: float
    dig_bala: float
    kala_bala: float
    cheshta_bala: float
    naisargika_bala: float
    drik_bala: float
    actual_virupas: float
    actual_rupas: float
    bphs_required_virupas: float
    bphs_required_rupas: float
    normalized_ratio: float


class HouseTrajectoryPoint(BaseModel):
    timestamp: int
    iso_date: str
    age_years: float
    md: str
    ad: str
    pd: str
    jupiter_rashi: int
    jupiter_house: int
    saturn_rashi: int
    saturn_house: int
    double_transit_houses: List[int]
    baseline: float
    h1: float
    h2: float
    h3: float
    h4: float
    h5: float
    h6: float
    h7: float
    h8: float
    h9: float
    h10: float
    h11: float
    h12: float


class TransitEventMarker(BaseModel):
    id: str
    timestamp: int
    iso_date: str
    age_years: float
    house: int
    house_label: str
    peak_ratio: float
    crossing_from: float
    dasha_label: str
    transit_trigger: str
    is_double_transit: bool
    summary: str


class MahadashaBand(BaseModel):
    planet_code: str
    planet_id: PlanetId
    start_age: float
    end_age: float
    start_iso: str
    end_iso: str


class BhagyarekhaResponse(BaseModel):
    seeker_name: str
    birth_timestamp: int
    baseline_threshold: float
    window_start_year: float
    window_end_year: float
    granularity: Literal["macro", "meso", "micro"]
    shadbala: List[ShadbalaSummary]
    mahadasha_bands: List[MahadashaBand]
    series: List[HouseTrajectoryPoint]
    event_markers: List[TransitEventMarker]


# ---------------------------------------------------------------------------
# Astronomical & BPHS Shadbala Mathematics
# ---------------------------------------------------------------------------

def _norm360(deg: float) -> float:
    return ((deg % 360.0) + 360.0) % 360.0


def _angular_dist(a: float, b: float) -> float:
    diff = abs(_norm360(a - b))
    return 360.0 - diff if diff > 180.0 else diff


def _get_rashi(deg: float) -> int:
    return int(_norm360(deg) // 30.0) + 1


def _get_sign_zero(deg: float) -> int:
    return int(_norm360(deg) // 30.0)


def _get_house(planet_deg: float, asc_deg: float) -> int:
    return ((_get_sign_zero(planet_deg) - _get_sign_zero(asc_deg) + 12) % 12) + 1


def _tz_offset(lat: float, lon: float) -> float:
    if 6.0 <= lat <= 38.0 and 68.0 <= lon <= 90.0:
        return 5.5
    return round((lon / 15.0) * 2.0) / 2.0


def _julian_day(year: int, month: int, day: int, hours_ut: float) -> float:
    y, m = year, month
    if m <= 2:
        y -= 1
        m += 12
    a = y // 100
    b = 2 - a + (a // 4)
    return math.floor(365.25 * (y + 4716)) + math.floor(30.6001 * (m + 1)) + day + b - 1524.5 + hours_ut / 24.0


def _lahiri_ayanamsha(jd: float) -> float:
    t = (jd - 2451545.0) / 36525.0
    return 23.853056 + 1.39604167 * t + 0.000308 * t * t


def _sidereal_sun_at_jd(jd: float) -> Tuple[float, float]:
    t = (jd - 2451545.0) / 36525.0
    l_sun = 280.46646 + 36000.76983 * t
    m_sun = math.radians(_norm360(357.52911 + 35999.05029 * t))
    c_sun = 1.9146 * math.sin(m_sun) + 0.02 * math.sin(2.0 * m_sun)
    trop_sun = _norm360(l_sun + c_sun)
    sid_sun = _norm360(trop_sun - _lahiri_ayanamsha(jd))
    return sid_sun, trop_sun


def _sidereal_mc(jd: float, lon: float) -> float:
    jd0 = math.floor(jd - 0.5) + 0.5
    t0 = (jd0 - 2451545.0) / 36525.0
    gmst0 = _norm360(100.46061837 + 36000.770053608 * t0 + 0.000387933 * t0 * t0)
    ut_hours = (jd - jd0) * 24.0
    gmst = _norm360(gmst0 + ut_hours * 15.0410686)
    lst_rad = math.radians(_norm360(gmst + lon))
    eps_rad = math.radians(OBLIQUITY_DEG)
    mc_trop = _norm360(math.degrees(math.atan2(math.sin(lst_rad), math.cos(lst_rad) * math.cos(eps_rad))))
    return _norm360(mc_trop - _lahiri_ayanamsha(jd))


def _find_prev_sun_crossing(jd_ref: float, target_deg: float) -> float:
    sid_sun, _ = _sidereal_sun_at_jd(jd_ref)
    delta = _norm360(sid_sun - target_deg)
    if delta < 0.05:
        delta = 0.0
    jd_est = jd_ref - delta / 0.985647
    for _ in range(4):
        cur, _ = _sidereal_sun_at_jd(jd_est)
        diff = cur - target_deg
        if diff > 180.0:
            diff -= 360.0
        if diff < -180.0:
            diff += 360.0
        jd_est -= diff / 0.985647
    return jd_est


def _solar_day_cycle(jd: float, lat: float, lon: float, tz_offset: float) -> Tuple[float, float, float, float, float]:
    _, trop_sun = _sidereal_sun_at_jd(jd)
    t = (jd - 2451545.0) / 36525.0
    l0 = math.radians(_norm360(280.46646 + 36000.76983 * t))
    e = 0.016708634 - 0.000042037 * t
    m = math.radians(_norm360(357.52911 + 35999.05029 * t))
    y = math.tan(math.radians(OBLIQUITY_DEG) / 2.0) ** 2
    eq_time_rad = (
        y * math.sin(2.0 * l0)
        - 2.0 * e * math.sin(m)
        + 4.0 * e * y * math.sin(m) * math.cos(2.0 * l0)
        - 0.5 * y * y * math.sin(4.0 * l0)
        - 1.25 * e * e * math.sin(2.0 * m)
    )
    eq_time_min = 4.0 * math.degrees(eq_time_rad)
    solar_noon = 12.0 + (tz_offset * 15.0 - lon) / 15.0 - eq_time_min / 60.0

    sin_decl = math.sin(math.radians(OBLIQUITY_DEG)) * math.sin(math.radians(trop_sun))
    decl_rad = math.asin(max(-1.0, min(1.0, sin_decl)))
    lat_rad = math.radians(max(-65.0, min(65.0, lat)))

    cos_h0 = (
        math.cos(math.radians(90.833)) - math.sin(lat_rad) * math.sin(decl_rad)
    ) / (math.cos(lat_rad) * math.cos(decl_rad))
    cos_h0 = max(-0.98, min(0.98, cos_h0))
    half_day = math.degrees(math.acos(cos_h0)) / 15.0

    sunrise = solar_noon - half_day
    sunset = solar_noon + half_day
    return sunrise, sunset, solar_noon, (sunset - sunrise), (24.0 - (sunset - sunrise))


def _vedic_weekday_ctx(jd: float, lat: float, lon: float, tz_offset: float):
    local_jd = jd + tz_offset / 24.0
    local_day_floor = math.floor(local_jd + 0.5)
    local_hour = (local_jd + 0.5 - local_day_floor) * 24.0
    sunrise, sunset, solar_noon, day_dur, night_dur = _solar_day_cycle(jd, lat, lon, tz_offset)

    weekday_idx = int((local_day_floor + 1) % 7)
    hours_since_sunrise = local_hour - sunrise
    if hours_since_sunrise < 0.0:
        weekday_idx = (weekday_idx + 6) % 7
        hours_since_sunrise += 24.0

    is_daytime = sunrise <= local_hour < sunset
    return weekday_idx, hours_since_sunrise, day_dur, night_dur, is_daytime, solar_noon


def _varga_sign(deg: float, varga: int) -> int:
    d = _norm360(deg)
    sign = int(d // 30.0)
    in_sign = d % 30.0
    is_odd = (sign % 2) == 0

    if varga == 1:
        return sign
    if varga == 2:
        return (4 if in_sign < 15.0 else 3) if is_odd else (3 if in_sign < 15.0 else 4)
    if varga == 3:
        return (sign + int(in_sign // 10.0) * 4) % 12
    if varga == 7:
        part = int(in_sign // (30.0 / 7.0))
        start = sign if is_odd else (sign + 6) % 12
        return (start + part) % 12
    if varga == 9:
        return int(d // (30.0 / 9.0)) % 12
    if varga == 12:
        return (sign + int(in_sign // 2.5)) % 12
    # D30 Trimshamsha
    if is_odd:
        if in_sign < 5.0:
            return 0
        if in_sign < 10.0:
            return 10
        if in_sign < 18.0:
            return 8
        if in_sign < 25.0:
            return 2
        return 6
    if in_sign < 5.0:
        return 1
    if in_sign < 12.0:
        return 5
    if in_sign < 20.0:
        return 11
    if in_sign < 25.0:
        return 9
    return 7


def _saptavargaja_bala(pid: SevenPlanetId, deg_map: Dict[SevenPlanetId, float]) -> float:
    planet_deg = deg_map[pid]
    rashi_sign = _get_sign_zero(planet_deg)
    in_sign = planet_deg % 30.0

    def combined_maitri(other: SevenPlanetId) -> int:
        if other == pid:
            return 2
        other_sign = _get_sign_zero(deg_map[other])
        dist = ((other_sign - rashi_sign + 12) % 12) + 1
        tatkalika = 1 if dist in (2, 3, 4, 10, 11, 12) else -1
        return NAISARGIKA_MAITRI[pid][other] + tatkalika

    def score_varga(varga: int) -> float:
        v_sign = _varga_sign(planet_deg, varga)
        if varga == 1:
            mt_sign, mt_s, mt_e = MOOLATRIKONA_SPAN[pid]
            if v_sign == mt_sign and mt_s <= in_sign <= mt_e:
                return 45.0
        if v_sign in OWN_SIGNS[pid]:
            return 30.0
        lord = SIGN_LORDS_ZERO[v_sign]
        rel = combined_maitri(lord)
        if rel >= 2:
            return 22.5
        if rel == 1:
            return 15.0
        if rel == 0:
            return 7.5
        if rel == -1:
            return 3.75
        return 1.875

    return sum(score_varga(v) for v in (1, 2, 3, 7, 9, 12, 30))


def _aspect_virupas(aspecter: SevenPlanetId, diff_deg: float) -> float:
    d = _norm360(diff_deg)
    base = 0.0
    if 30.0 <= d < 60.0:
        base = (d - 30.0) / 2.0
    elif 60.0 <= d < 90.0:
        base = 15.0 + (d - 60.0)
    elif 90.0 <= d < 120.0:
        base = 45.0 - (d - 90.0) / 2.0
    elif 120.0 <= d < 150.0:
        base = 30.0 - (d - 120.0)
    elif 150.0 <= d < 180.0:
        base = (d - 150.0) * 2.0
    elif 180.0 <= d < 300.0:
        base = (300.0 - d) / 2.0

    special = 0.0
    if aspecter == "saturn" and ((60.0 <= d < 90.0) or (270.0 <= d < 300.0)):
        special = 45.0
    elif aspecter == "jupiter" and ((120.0 <= d < 150.0) or (240.0 <= d < 270.0)):
        special = 30.0
    elif aspecter == "mars" and ((90.0 <= d < 120.0) or (210.0 <= d < 240.0)):
        special = 15.0

    return min(60.0, base + special)


def _mean_longitudes(jd: float) -> Dict[SevenPlanetId, float]:
    t = (jd - 2451545.0) / 36525.0
    ayan = _lahiri_ayanamsha(jd)
    return {
        "sun": _norm360(280.46646 + 36000.76983 * t - ayan),
        "moon": _norm360(218.3165 + 481267.8813 * t - ayan),
        "mars": _norm360(355.45332 + 19140.30268 * t - ayan),
        "mercury": _norm360(252.25084 + 149472.67411 * t - ayan),
        "jupiter": _norm360(34.40438 + 3034.74612 * t - ayan),
        "venus": _norm360(181.97973 + 58517.81538 * t - ayan),
        "saturn": _norm360(49.94432 + 1222.49362 * t - ayan),
    }


def _parse_birth_ctx(birth_date: str, birth_time: str, lat: float, lon: float) -> Tuple[int, float, float, float]:
    try:
        dt_part = datetime.strptime(birth_date, "%Y-%m-%d")
        parts = birth_time.split(":")
        hr = int(parts[0])
        mn = int(parts[1]) if len(parts) > 1 else 0
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid birth date/time: {exc}") from exc

    tz_offset = _tz_offset(lat, lon)
    local_hours = hr + mn / 60.0
    utc_dt = datetime(dt_part.year, dt_part.month, dt_part.day, tzinfo=timezone.utc) + timedelta(
        hours=local_hours - tz_offset
    )
    utc_hours_raw = local_hours - tz_offset
    day_offset = -1 if utc_hours_raw < 0 else (1 if utc_hours_raw >= 24 else 0)
    utc_hours = utc_hours_raw % 24.0
    jd = _julian_day(dt_part.year, dt_part.month, dt_part.day + day_offset, utc_hours)
    return int(utc_dt.timestamp()), jd, tz_offset, local_hours


def compute_bphs_shadbala(
    planets: List[PlanetPositionInput],
    asc_deg: float,
    birth_date: str,
    birth_time: str,
    lat: float,
    lon: float,
    precomputed: Optional[List[ShadbalaInput]] = None,
) -> Dict[PlanetId, ShadbalaSummary]:
    if precomputed and len(precomputed) == 9:
        out: Dict[PlanetId, ShadbalaSummary] = {}
        for item in precomputed:
            req = item.bphs_required_virupas or BPHS_MIN_VIRUPAS[item.planet]
            out[item.planet] = ShadbalaSummary(
                planet=item.planet,
                sthana_bala=0.0,
                dig_bala=0.0,
                kala_bala=0.0,
                cheshta_bala=0.0,
                naisargika_bala=0.0,
                drik_bala=0.0,
                actual_virupas=round(item.actual_virupas, 2),
                actual_rupas=round(item.actual_virupas / 60.0, 2),
                bphs_required_virupas=req,
                bphs_required_rupas=round(req / 60.0, 2),
                normalized_ratio=round(item.actual_virupas / req, 4),
            )
        return out

    _, jd, tz_offset, local_hours = _parse_birth_ctx(birth_date, birth_time, lat, lon)
    ayanamsha = _lahiri_ayanamsha(jd)
    mc_deg = _sidereal_mc(jd, lon)
    cusp1 = _norm360(asc_deg)
    cusp7 = _norm360(cusp1 + 180.0)
    cusp10 = _norm360(mc_deg)
    cusp4 = _norm360(cusp10 + 180.0)

    deg_map: Dict[SevenPlanetId, float] = {gid: 0.0 for gid in SEVEN_GRAHAS}
    rahu_deg = 326.1
    ketu_deg = 146.1
    for p in planets:
        if p.id == "rahu":
            rahu_deg = _norm360(p.current_degree)
        elif p.id == "ketu":
            ketu_deg = _norm360(p.current_degree)
        else:
            deg_map[p.id] = _norm360(p.current_degree)  # type: ignore[index]

    w_idx, hrs_since_sr, day_dur, night_dur, is_day, solar_noon = _vedic_weekday_ctx(jd, lat, lon, tz_offset)
    vara_lord = WEEKDAY_LORDS[w_idx]

    hora_dur = (day_dur / 12.0) if is_day else (night_dur / 12.0)
    elapsed_half = hrs_since_sr if is_day else (hrs_since_sr - day_dur)
    hora_offset = (0 if is_day else 12) + max(0, min(11, int(elapsed_half // hora_dur)))
    hora_lord = HORA_CYCLE[(HORA_CYCLE.index(vara_lord) + hora_offset) % 7]

    if is_day:
        frac = hrs_since_sr / day_dur
        tribhaga_lord: SevenPlanetId = "mercury" if frac < 1.0 / 3.0 else ("sun" if frac < 2.0 / 3.0 else "saturn")
    else:
        frac = (hrs_since_sr - day_dur) / night_dur
        tribhaga_lord = "moon" if frac < 1.0 / 3.0 else ("venus" if frac < 2.0 / 3.0 else "mars")

    sid_sun, _ = _sidereal_sun_at_jd(jd)
    month_start_deg = math.floor(sid_sun / 30.0) * 30.0
    abda_jd = _find_prev_sun_crossing(jd, 0.0)
    masa_jd = _find_prev_sun_crossing(jd, month_start_deg)
    abda_lord = WEEKDAY_LORDS[_vedic_weekday_ctx(abda_jd, lat, lon, tz_offset)[0]]
    masa_lord = WEEKDAY_LORDS[_vedic_weekday_ctx(masa_jd, lat, lon, tz_offset)[0]]

    sun_deg = deg_map["sun"]
    moon_deg = deg_map["moon"]
    moon_sun_diff = _norm360(moon_deg - sun_deg)
    paksha_angle = moon_sun_diff if moon_sun_diff <= 180.0 else (360.0 - moon_sun_diff)

    diff_from_noon = abs(((local_hours - solar_noon + 36.0) % 24.0) - 12.0)
    diurnal_ratio = max(0.0, min(1.0, 1.0 - diff_from_noon / 12.0))

    is_moon_benefic = paksha_angle >= 60.0
    is_mercury_afflicted = any(_angular_dist(deg_map["mercury"], deg_map[m]) <= 12.0 for m in ("sun", "mars", "saturn"))
    is_mercury_benefic = not is_mercury_afflicted
    mean_longs = _mean_longitudes(jd)

    raw_comp: Dict[SevenPlanetId, Dict[str, float]] = {}

    for pid in SEVEN_GRAHAS:
        deg = deg_map[pid]
        rashi_zero = _get_sign_zero(deg)
        nav_zero = _varga_sign(deg, 9)
        in_sign = deg % 30.0
        house = _get_house(deg, asc_deg)

        # 1. Sthana Bala
        debil_deg = _norm360(EXALTATION_DEG[pid] + 180.0)
        uchcha_bala = (_angular_dist(deg, debil_deg) / 180.0) * 60.0
        saptavargaja_bala = _saptavargaja_bala(pid, deg_map)

        is_female = pid in ("moon", "venus")
        rashi_match = (rashi_zero % 2 == 1) if is_female else (rashi_zero % 2 == 0)
        nav_match = (nav_zero % 2 == 1) if is_female else (nav_zero % 2 == 0)
        ojayugma_bala = (15.0 if rashi_match else 0.0) + (15.0 if nav_match else 0.0)

        kendradi_bala = 60.0 if house in (1, 4, 7, 10) else (30.0 if house in (2, 5, 8, 11) else 15.0)

        decan = int(in_sign // 10.0)
        drekkana_bala = 0.0
        if pid in ("sun", "mars", "jupiter") and decan == 0:
            drekkana_bala = 15.0
        elif pid in ("mercury", "saturn") and decan == 1:
            drekkana_bala = 15.0
        elif pid in ("moon", "venus") and decan == 2:
            drekkana_bala = 15.0

        sthana_bala = uchcha_bala + saptavargaja_bala + ojayugma_bala + kendradi_bala + drekkana_bala

        # 2. Dig Bala
        if pid in ("sun", "mars"):
            zero_cusp = cusp4
        elif pid in ("moon", "venus"):
            zero_cusp = cusp10
        elif pid in ("mercury", "jupiter"):
            zero_cusp = cusp7
        else:
            zero_cusp = cusp1
        dig_bala = (_angular_dist(deg, zero_cusp) / 180.0) * 60.0

        # 3. Kala Bala
        if pid in ("sun", "jupiter", "venus"):
            natonnata_bala = 60.0 * diurnal_ratio
        elif pid in ("moon", "mars", "saturn"):
            natonnata_bala = 60.0 * (1.0 - diurnal_ratio)
        else:
            natonnata_bala = 60.0

        is_nat_ben_paksha = pid in ("jupiter", "venus", "moon") or (pid == "mercury" and is_mercury_benefic)
        paksha_base = (paksha_angle / 180.0) * 60.0 if is_nat_ben_paksha else ((180.0 - paksha_angle) / 180.0) * 60.0

        tribhaga_bala = 60.0 if (pid == "jupiter" or pid == tribhaga_lord) else 0.0
        abda_bala = 15.0 if pid == abda_lord else 0.0
        masa_bala = 30.0 if pid == masa_lord else 0.0
        vara_bala = 45.0 if pid == vara_lord else 0.0
        hora_bala = 60.0 if pid == hora_lord else 0.0

        trop_deg = _norm360(deg + ayanamsha)
        sin_decl = math.sin(math.radians(OBLIQUITY_DEG)) * math.sin(math.radians(trop_deg))
        decl_deg = math.degrees(math.asin(max(-1.0, min(1.0, sin_decl))))
        if pid in ("sun", "mars", "jupiter", "venus"):
            ayana_base = ((OBLIQUITY_DEG + decl_deg) / (2.0 * OBLIQUITY_DEG)) * 60.0
        elif pid in ("moon", "saturn"):
            ayana_base = ((OBLIQUITY_DEG - decl_deg) / (2.0 * OBLIQUITY_DEG)) * 60.0
        else:
            ayana_base = ((OBLIQUITY_DEG + abs(decl_deg)) / (2.0 * OBLIQUITY_DEG)) * 60.0

        kala_bala = (
            natonnata_bala + paksha_base + tribhaga_bala
            + abda_bala + masa_bala + vara_bala + hora_bala + ayana_base
        )

        # 4. Cheshta Bala
        if pid == "sun":
            cheshta_bala = ayana_base
        elif pid == "moon":
            cheshta_bala = paksha_base
        else:
            seeghrocca = mean_longs[pid] if pid in ("mercury", "venus") else mean_longs["sun"]
            madhya = mean_longs["sun"] if pid in ("mercury", "venus") else mean_longs[pid]
            half_arc = _norm360(deg - madhya)
            if half_arc > 180.0:
                half_arc -= 360.0
            avg_long = _norm360(madhya + half_arc / 2.0)
            chesta_kendra = _angular_dist(seeghrocca, avg_long)
            cheshta_bala = (chesta_kendra / 180.0) * 60.0

        # 5. Naisargika Bala
        naisargika_bala = NAISARGIKA_BALA[pid]

        # 6. Drik Bala
        net_aspect = 0.0
        for asp in SEVEN_GRAHAS:
            if asp == pid:
                continue
            asp_val = _aspect_virupas(asp, _norm360(deg - deg_map[asp]))
            is_asp_ben = (
                asp in ("jupiter", "venus")
                or (asp == "moon" and is_moon_benefic)
                or (asp == "mercury" and is_mercury_benefic)
            )
            net_aspect += asp_val if is_asp_ben else -asp_val
        drik_bala = net_aspect / 4.0

        raw_comp[pid] = {
            "sthana": sthana_bala,
            "dig": dig_bala,
            "kala": kala_bala,
            "cheshta": cheshta_bala,
            "naisargika": naisargika_bala,
            "drik": drik_bala,
        }

    # Yuddha Bala
    war_planets: List[SevenPlanetId] = ["mars", "mercury", "jupiter", "venus", "saturn"]
    for i in range(len(war_planets)):
        for j in range(i + 1, len(war_planets)):
            p1, p2 = war_planets[i], war_planets[j]
            if _angular_dist(deg_map[p1], deg_map[p2]) <= 1.0:
                s1 = raw_comp[p1]["sthana"] + raw_comp[p1]["dig"] + raw_comp[p1]["kala"]
                s2 = raw_comp[p2]["sthana"] + raw_comp[p2]["dig"] + raw_comp[p2]["kala"]
                diff_war = abs(s1 - s2)
                if deg_map[p1] >= deg_map[p2]:
                    raw_comp[p1]["kala"] += diff_war / 2.0
                    raw_comp[p2]["kala"] -= diff_war / 2.0
                else:
                    raw_comp[p2]["kala"] += diff_war / 2.0
                    raw_comp[p1]["kala"] -= diff_war / 2.0

    summaries: Dict[PlanetId, ShadbalaSummary] = {}
    for pid in SEVEN_GRAHAS:
        c = raw_comp[pid]
        total_v = max(60.0, c["sthana"] + c["dig"] + c["kala"] + c["cheshta"] + c["naisargika"] + c["drik"])
        req = BPHS_MIN_VIRUPAS[pid]
        summaries[pid] = ShadbalaSummary(
            planet=pid,
            sthana_bala=round(c["sthana"], 1),
            dig_bala=round(c["dig"], 1),
            kala_bala=round(c["kala"], 1),
            cheshta_bala=round(c["cheshta"], 1),
            naisargika_bala=round(c["naisargika"], 1),
            drik_bala=round(c["drik"], 1),
            actual_virupas=round(total_v, 2),
            actual_rupas=round(total_v / 60.0, 2),
            bphs_required_virupas=req,
            bphs_required_rupas=round(req / 60.0, 2),
            normalized_ratio=round(total_v / req, 4),
        )

    # Rahu & Ketu derived from sign dispositor + nodal house/exaltation strength
    for node_id in ("rahu", "ketu"):
        deg = rahu_deg if node_id == "rahu" else ketu_deg
        sign_zero = _get_sign_zero(deg)
        house = _get_house(deg, asc_deg)
        disp = summaries[SIGN_LORDS_ZERO[sign_zero]]
        uchcha_n = (_angular_dist(deg, _norm360(EXALTATION_DEG[node_id] + 180.0)) / 180.0) * 60.0
        kendra_n = 60.0 if house in (1, 4, 7, 10) else (45.0 if house in (3, 6, 11) else 22.5)
        sthana_n = disp.sthana_bala * 0.55 + uchcha_n + kendra_n
        dig_n = disp.dig_bala
        kala_n = disp.kala_bala * 0.8
        cheshta_n = 45.0
        naisargika_n = 17.14
        drik_n = disp.drik_bala
        total_n = max(120.0, sthana_n + dig_n + kala_n + cheshta_n + naisargika_n + drik_n)
        req = BPHS_MIN_VIRUPAS[node_id]

        summaries[node_id] = ShadbalaSummary(
            planet=node_id,  # type: ignore[arg-type]
            sthana_bala=round(sthana_n, 1),
            dig_bala=round(dig_n, 1),
            kala_bala=round(kala_n, 1),
            cheshta_bala=round(cheshta_n, 1),
            naisargika_bala=round(naisargika_n, 1),
            drik_bala=round(drik_n, 1),
            actual_virupas=round(total_n, 2),
            actual_rupas=round(total_n / 60.0, 2),
            bphs_required_virupas=req,
            bphs_required_rupas=round(req / 60.0, 2),
            normalized_ratio=round(total_n / req, 4),
        )

    return summaries


def build_vimshottari_timeline(birth_ts: int, moon_deg: float):
    nak_span = 360.0 / 27.0
    nak_idx = int(_norm360(moon_deg) // nak_span) % 27
    deg_in_nak = _norm360(moon_deg) - nak_idx * nak_span
    frac_elapsed = deg_in_nak / nak_span

    start_lord_idx = nak_idx % 9
    _, _, first_years = DASHA_ORDER[start_lord_idx]
    cursor = float(birth_ts) - (first_years * SECONDS_PER_YEAR * frac_elapsed)

    bands: List[MahadashaBand] = []
    tree = []

    for i in range(9):
        m_code, m_pid, m_years = DASHA_ORDER[(start_lord_idx + i) % 9]
        m_dur = m_years * SECONDS_PER_YEAR
        m_start = cursor
        m_end = m_start + m_dur

        bands.append(
            MahadashaBand(
                planet_code=m_code,
                planet_id=m_pid,
                start_age=round(max(0.0, (m_start - birth_ts) / SECONDS_PER_YEAR), 2),
                end_age=round(min(120.0, (m_end - birth_ts) / SECONDS_PER_YEAR), 2),
                start_iso=datetime.fromtimestamp(max(birth_ts, m_start), tz=timezone.utc).strftime("%Y-%m-%d"),
                end_iso=datetime.fromtimestamp(min(birth_ts + 120 * SECONDS_PER_YEAR, m_end), tz=timezone.utc).strftime("%Y-%m-%d"),
            )
        )

        a_idx_base = [c for c, _, _ in DASHA_ORDER].index(m_code)
        a_cursor = m_start
        ad_list = []
        for j in range(9):
            a_code, _, a_years = DASHA_ORDER[(a_idx_base + j) % 9]
            a_dur = m_dur * (a_years / float(TOTAL_CYCLE_YEARS))
            a_start = a_cursor
            a_end = a_start + a_dur

            p_idx_base = [c for c, _, _ in DASHA_ORDER].index(a_code)
            p_cursor = a_start
            pd_list = []
            for k in range(9):
                p_code, _, p_years = DASHA_ORDER[(p_idx_base + k) % 9]
                p_dur = a_dur * (p_years / float(TOTAL_CYCLE_YEARS))
                p_start = p_cursor
                p_end = p_start + p_dur
                pd_list.append((p_code, p_start, p_end))
                p_cursor = p_end

            ad_list.append((a_code, a_start, a_end, pd_list))
            a_cursor = a_end

        tree.append((m_code, m_start, m_end, ad_list))
        cursor = m_end

    return bands, tree


def find_active_dasha(tree, ts: float) -> Tuple[str, str, str]:
    for m_code, m_s, m_e, ads in tree:
        if m_s <= ts <= m_e:
            for a_code, a_s, a_e, pds in ads:
                if a_s <= ts <= a_e:
                    for p_code, p_s, p_e in pds:
                        if p_s <= ts <= p_e:
                            return m_code, a_code, p_code
                    return m_code, a_code, a_code
            return m_code, m_code, m_code
    last_m = tree[-1][0]
    return last_m, last_m, last_m


def build_house_influence_matrix(
    planets: List[PlanetPositionInput], asc_deg: float
) -> Tuple[Dict[PlanetId, Dict[int, float]], Dict[int, PlanetId]]:
    asc_sign_zero = _get_sign_zero(asc_deg)
    house_lords: Dict[int, PlanetId] = {
        h: SIGN_LORDS_ZERO[(asc_sign_zero + h - 1) % 12] for h in range(1, 13)
    }

    pos_map = {p.id: _get_house(p.current_degree, asc_deg) for p in planets}
    matrix: Dict[PlanetId, Dict[int, float]] = {}

    for pid in CODE_TO_PLANET.values():
        weights: Dict[int, float] = {h: 0.08 for h in range(1, 13)}
        for h, lord in house_lords.items():
            if lord == pid:
                weights[h] += 0.65

        occ = pos_map.get(pid, 1)
        weights[occ] += 0.55
        weights[((occ - 1 + 6) % 12) + 1] += 0.35
        if pid == "mars":
            weights[((occ - 1 + 3) % 12) + 1] += 0.32
            weights[((occ - 1 + 7) % 12) + 1] += 0.32
        elif pid in ("jupiter", "rahu", "ketu"):
            weights[((occ - 1 + 4) % 12) + 1] += 0.38
            weights[((occ - 1 + 8) % 12) + 1] += 0.38
        elif pid == "saturn":
            weights[((occ - 1 + 2) % 12) + 1] += 0.30
            weights[((occ - 1 + 9) % 12) + 1] += 0.32

        for kh in KARAKA_HOUSES.get(pid, []):
            weights[kh] += 0.22

        for h in range(1, 13):
            weights[h] = min(1.35, weights[h])
        matrix[pid] = weights

    return matrix, house_lords


def compute_slow_transit_rashi(base_deg: float, birth_ts: int, ts: float, orbital_years: float) -> int:
    elapsed_years = (ts - birth_ts) / SECONDS_PER_YEAR
    retro_harmonic = 4.2 * math.sin(2.0 * math.pi * elapsed_years)
    deg = _norm360(base_deg + (elapsed_years / orbital_years) * 360.0 + retro_harmonic)
    return _get_rashi(deg)


# ---------------------------------------------------------------------------
# FastAPI Endpoint
# ---------------------------------------------------------------------------

@router.post("/trajectory", response_model=BhagyarekhaResponse)
def compute_bhagyarekha_trajectory(req: BhagyarekhaRequest) -> BhagyarekhaResponse:
    if req.window_end_year <= req.window_start_year:
        raise HTTPException(status_code=400, detail="window_end_year must exceed window_start_year")

    birth_ts, _, _, _ = _parse_birth_ctx(req.birth_date, req.birth_time, req.latitude, req.longitude)

    shadbala_map = compute_bphs_shadbala(
        req.planets,
        req.ascendant_degree,
        req.birth_date,
        req.birth_time,
        req.latitude,
        req.longitude,
        req.shadbala_scores,
    )

    deg_map = {p.id: p.current_degree for p in req.planets}
    moon_deg = deg_map.get("moon", 65.5)
    jup_birth_deg = deg_map.get("jupiter", 72.4)
    sat_birth_deg = deg_map.get("saturn", 342.6)

    asc_rashi = _get_rashi(req.ascendant_degree)
    moon_rashi = _get_rashi(moon_deg)

    bands, dasha_tree = build_vimshottari_timeline(birth_ts, moon_deg)
    influence_matrix, house_lords = build_house_influence_matrix(req.planets, req.ascendant_degree)

    span_years = req.window_end_year - req.window_start_year
    granularity: Literal["macro", "meso", "micro"] = (
        "macro" if span_years > 40.0 else ("meso" if span_years > 8.0 else "micro")
    )

    start_ts = birth_ts + req.window_start_year * SECONDS_PER_YEAR
    end_ts = birth_ts + req.window_end_year * SECONDS_PER_YEAR
    step_sec = (end_ts - start_ts) / float(req.sample_count - 1)

    series: List[HouseTrajectoryPoint] = []
    event_markers: List[TransitEventMarker] = []
    prev_houses: Optional[Dict[int, float]] = None
    last_event_age_by_house: Dict[int, float] = {}

    for idx in range(req.sample_count):
        ts = start_ts + idx * step_sec
        age_years = round((ts - birth_ts) / SECONDS_PER_YEAR, 3)
        iso_date = datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")

        md_code, ad_code, pd_code = find_active_dasha(dasha_tree, ts)
        md_pid = CODE_TO_PLANET[md_code]
        ad_pid = CODE_TO_PLANET[ad_code]
        pd_pid = CODE_TO_PLANET[pd_code]

        jup_rashi = compute_slow_transit_rashi(jup_birth_deg, birth_ts, ts, 11.862)
        sat_rashi = compute_slow_transit_rashi(sat_birth_deg, birth_ts, ts, 29.457)

        jup_house = ((jup_rashi - asc_rashi + 12) % 12) + 1
        sat_house = ((sat_rashi - asc_rashi + 12) % 12) + 1
        jup_from_moon = ((jup_rashi - moon_rashi + 12) % 12) + 1
        sat_from_moon = ((sat_rashi - moon_rashi + 12) % 12) + 1

        jup_aspect_houses = {
            jup_house,
            ((jup_house - 1 + 4) % 12) + 1,
            ((jup_house - 1 + 6) % 12) + 1,
            ((jup_house - 1 + 8) % 12) + 1,
        }
        sat_aspect_houses = {
            sat_house,
            ((sat_house - 1 + 2) % 12) + 1,
            ((sat_house - 1 + 6) % 12) + 1,
            ((sat_house - 1 + 9) % 12) + 1,
        }
        double_transit_houses = sorted(jup_aspect_houses.intersection(sat_aspect_houses))

        h_vals: Dict[int, float] = {}
        for h in range(1, 13):
            lord_ratio = shadbala_map[house_lords[h]].normalized_ratio

            md_term = shadbala_map[md_pid].normalized_ratio * (0.62 + 0.48 * influence_matrix[md_pid][h])
            ad_term = shadbala_map[ad_pid].normalized_ratio * (0.62 + 0.48 * influence_matrix[ad_pid][h])
            pd_term = shadbala_map[pd_pid].normalized_ratio * (0.62 + 0.48 * influence_matrix[pd_pid][h])
            dasha_composite = 0.50 * md_term + 0.30 * ad_term + 0.20 * pd_term

            transit_mod = 0.0
            if h in jup_aspect_houses:
                transit_mod += 0.14 if jup_from_moon in (2, 5, 7, 9, 11) else 0.08
            if h in sat_aspect_houses:
                transit_mod += 0.09 if sat_from_moon in (3, 6, 11) else -0.06
            if h in double_transit_houses:
                transit_mod += 0.12

            raw_val = 0.34 * lord_ratio + 0.66 * dasha_composite + transit_mod
            h_vals[h] = round(max(0.25, min(2.4, raw_val)), 4)

        series.append(
            HouseTrajectoryPoint(
                timestamp=int(ts),
                iso_date=iso_date,
                age_years=age_years,
                md=md_code,
                ad=ad_code,
                pd=pd_code,
                jupiter_rashi=jup_rashi,
                jupiter_house=jup_house,
                saturn_rashi=sat_rashi,
                saturn_house=sat_house,
                double_transit_houses=double_transit_houses,
                baseline=1.0,
                h1=h_vals[1], h2=h_vals[2], h3=h_vals[3], h4=h_vals[4],
                h5=h_vals[5], h6=h_vals[6], h7=h_vals[7], h8=h_vals[8],
                h9=h_vals[9], h10=h_vals[10], h11=h_vals[11], h12=h_vals[12],
            )
        )

        if prev_houses is not None:
            for h in range(1, 13):
                crossed_up = prev_houses[h] < 1.0 <= h_vals[h]
                transit_triggered = (h in jup_aspect_houses) or (h in sat_aspect_houses)
                last_age = last_event_age_by_house.get(h, -99.0)
                min_gap = 1.5 if span_years > 20 else 0.25
                if crossed_up and transit_triggered and (age_years - last_age) >= min_gap:
                    is_dt = h in double_transit_houses
                    trigger_parts = []
                    if h in jup_aspect_houses:
                        trigger_parts.append(f"Jupiter in {RASHI_NAMES[jup_rashi - 1]} (H{jup_house})")
                    if h in sat_aspect_houses:
                        trigger_parts.append(f"Saturn in {RASHI_NAMES[sat_rashi - 1]} (H{sat_house})")
                    trigger_text = " + ".join(trigger_parts)
                    last_event_age_by_house[h] = age_years

                    event_markers.append(
                        TransitEventMarker(
                            id=f"evt-h{h}-{int(ts)}",
                            timestamp=int(ts),
                            iso_date=iso_date,
                            age_years=age_years,
                            house=h,
                            house_label=f"H{h} · {BHAVA_NAMES[h]}",
                            peak_ratio=h_vals[h],
                            crossing_from=prev_houses[h],
                            dasha_label=f"{md_code}/{ad_code}/{pd_code}",
                            transit_trigger=trigger_text,
                            is_double_transit=is_dt,
                            summary=(
                                f"H{h} crossed above 1.00x threshold ({prev_houses[h]:.2f}x -> {h_vals[h]:.2f}x) "
                                f"during {md_code}-{ad_code}-{pd_code} with {trigger_text}."
                            ),
                        )
                    )

        prev_houses = h_vals

    event_markers.sort(key=lambda e: (e.is_double_transit, e.peak_ratio), reverse=True)
    capped_events = sorted(event_markers[:24], key=lambda e: e.timestamp)

    return BhagyarekhaResponse(
        seeker_name=req.seeker_name,
        birth_timestamp=birth_ts,
        baseline_threshold=1.0,
        window_start_year=req.window_start_year,
        window_end_year=req.window_end_year,
        granularity=granularity,
        shadbala=list(shadbala_map.values()),
        mahadasha_bands=bands,
        series=series,
        event_markers=capped_events,
    )
