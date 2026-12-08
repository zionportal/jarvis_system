"""Pure local computations available to the Jarvis capability registry."""
from datetime import date
from decimal import Decimal, localcontext
from functools import lru_cache
from math import isfinite
from statistics import mean, median, pstdev
from zoneinfo import ZoneInfo


def arithmetic(left: str, operation: str, right: str) -> dict:
    if max(len(left), len(right)) > 128:
        raise ValueError("Decimal input too long")
    a, b = Decimal(left), Decimal(right)
    if not all(v.is_finite() and abs(v.adjusted()) <= 1000 for v in (a, b)):
        raise ValueError("Supply finite decimals within exponent limits")
    import operator
    operations = {"add": operator.add, "subtract": operator.sub, "multiply": operator.mul, "divide": operator.truediv}
    with localcontext() as ctx:
        ctx.prec = 50
        return {"value": str(operations[operation](a, b))}


def compound(principal: float, annual_percent: float, years: int, periods_per_year: int = 12) -> dict:
    if not 0 <= years <= 200 or not 1 <= periods_per_year <= 366 or not 0 <= principal <= 1e18 or not -99 <= annual_percent <= 100:
        raise ValueError("Inputs outside supported investment range")
    amount = Decimal(str(principal)) * (1 + Decimal(str(annual_percent)) / (100 * periods_per_year)) ** (years * periods_per_year)
    return {"future_value": format(amount, ".2f"), "assumption": "Constant rate, no contributions or fees"}


def describe(values: list[float]) -> dict:
    if not 1 <= len(values) <= 10000 or not all(isfinite(v) for v in values):
        raise ValueError("Supply 1 to 10000 finite numbers")
    return {"count": len(values), "mean": mean(values), "median": median(values), "population_standard_deviation": pstdev(values)}


def elapsed_days(start: str, end: str) -> dict:
    return {"days": (date.fromisoformat(end) - date.fromisoformat(start)).days}


@lru_cache(maxsize=1)
def _units():
    import pint
    return pint.UnitRegistry()


def convert(value: float, source_unit: str, target_unit: str) -> dict:
    import re
    if not isfinite(value) or not all(re.fullmatch(r"[A-Za-z_]{1,40}", u) for u in (source_unit, target_unit)):
        raise ValueError("Use named units and a finite value")
    result = _units().Quantity(value, source_unit).to(target_unit)
    return {"value": float(result.magnitude), "unit": str(result.units)}


def _coordinates(lat, lon):
    if not -90 <= lat <= 90 or not -180 <= lon <= 180:
        raise ValueError("Coordinates outside range")


def distance(lat1: float, lon1: float, lat2: float, lon2: float) -> dict:
    from geographiclib.geodesic import Geodesic
    _coordinates(lat1, lon1)
    _coordinates(lat2, lon2)
    path = Geodesic.WGS84.Inverse(lat1, lon1, lat2, lon2)
    return {"kilometers": path["s12"] / 1000, "initial_bearing_degrees": path["azi1"] % 360}


def daylight(latitude: float, longitude: float, day: str, timezone: str) -> dict:
    from astral import Observer
    from astral.sun import sunrise, sunset
    _coordinates(latitude, longitude)
    args = (Observer(latitude, longitude), date.fromisoformat(day), ZoneInfo(timezone))
    return {"calculated_sunrise": sunrise(*args).isoformat(), "calculated_sunset": sunset(*args).isoformat()}


def fit_line(x: list[float], y: list[float], predict_at: float) -> dict:
    import numpy as np
    if not 2 <= len(x) == len(y) <= 10000 or len(set(x)) < 2 or not all(isfinite(v) for v in [*x,*y,predict_at]):
        raise ValueError("Supply equal finite samples with varying x")
    slope, intercept = np.polynomial.polynomial.polyfit(x, y, 1)[::-1]
    return {"slope": float(slope), "intercept": float(intercept), "prediction": float(intercept + slope * predict_at)}


def quadratic_minimum(a: float, b: float, c: float, lower: float, upper: float) -> dict:
    if lower > upper or not all(isfinite(v) for v in (a,b,c,lower,upper)):
        raise ValueError("Invalid bounds or coefficients")
    candidates = [lower, upper]
    if a > 0:
        candidates.append(max(lower,min(upper,-b/(2*a))))
    x = min(candidates,key=lambda n: (a*n+b)*n+c)
    return {"x": x, "minimum": (a*x+b)*x+c}


TOOLS = [
    ("math.arithmetic", "Calculate decimal add, subtract, multiply or divide.", arithmetic),
    ("finance.compound", "Project compound interest with a fixed annual percentage.", compound),
    ("statistics.describe", "Describe a numeric population including mean and spread.", describe),
    ("dates.elapsed", "Count elapsed calendar days between ISO dates.", elapsed_days),
    ("units.convert", "Convert named units including temperature and length.", convert),
    ("geo.distance", "Calculate ellipsoidal distance and bearing between coordinates.", distance),
    ("astronomy.daylight", "Calculate local sunrise and sunset from coordinates, ISO date and IANA timezone.", daylight),
    ("ml.linear_regression", "Fit a least-squares line and predict one value.", fit_line),
    ("optimization.quadratic", "Minimize a quadratic polynomial on a closed interval.", quadratic_minimum),
]
DEPENDENCIES = {"units.convert": ["pint"], "astronomy.daylight": ["astral"], "geo.distance": ["geographiclib"], "ml.linear_regression": ["numpy"]}


def integrate_samples(x: list[float], y: list[float]) -> dict:
    from scipy.integrate import trapezoid
    if not 2 <= len(x) == len(y) <= 10000 or not all(isfinite(v) for v in [*x, *y]):
        raise ValueError("Supply matching finite samples")
    if any(a >= b for a, b in zip(x, x[1:])):
        raise ValueError("Sample positions must increase")
    return {"integral": float(trapezoid(y, x=x)), "method": "trapezoidal rule"}


def polynomial_derivative(coefficients: list[int]) -> dict:
    from sympy import Poly, symbols
    if not 1 <= len(coefficients) <= 128 or any(abs(v) > 10**12 for v in coefficients):
        raise ValueError("Supply up to 128 bounded integer coefficients")
    polynomial = Poly.from_list(coefficients, gens=symbols("x"))
    return {"coefficients_descending": [int(v) for v in polynomial.diff().all_coeffs()]}


def loan_payment(principal: float, annual_percent: float, months: int) -> dict:
    import numpy_financial as npf
    if not 0 < principal <= 1e15 or not 0 <= annual_percent <= 100 or not 1 <= months <= 600:
        raise ValueError("Invalid principal, rate or loan term")
    rate = annual_percent / 1200
    return {"monthly_principal_and_interest": round(float(-npf.pmt(rate, months, principal)), 2),
            "assumption": "Fixed rate with end-of-month payments; excludes taxes, insurance and fees"}


def interpret_date(phrase: str, reference_date: str) -> dict:
    import dateparser
    from datetime import datetime, time
    if not 1 <= len(phrase) <= 128:
        raise ValueError("Supply a short English date phrase")
    base = datetime.combine(date.fromisoformat(reference_date), time())
    parsed = dateparser.parse(phrase, languages=["en"], settings={"RELATIVE_BASE": base, "DATE_ORDER": "MDY"})
    if parsed is None:
        raise ValueError("Date phrase not recognized")
    return {"date": parsed.date().isoformat(), "reference_date": reference_date}


def holiday_lookup(day: str, country_code: str, subdivision: str = "") -> dict:
    import holidays
    target = date.fromisoformat(day)
    if not 1900 <= target.year <= 2100:
        raise ValueError("Use a date between 1900 and 2100")
    country = country_code.upper()
    if country not in holidays.list_supported_countries(include_aliases=False):
        raise ValueError("Unsupported country code")
    calendar = holidays.country_holidays(country, subdiv=subdivision or None, years=target.year, language="en_US")
    return {"date": day, "country": country, "subdivision": subdivision, "public_holiday": calendar.get(target)}


TOOLS.extend([
    ("math.integrate_samples", "Numerically integrate values at increasing sample positions.", integrate_samples),
    ("math.polynomial_derivative", "Differentiate polynomial coefficients listed in descending power order.", polynomial_derivative),
    ("finance.loan_payment", "Calculate monthly principal and interest payments for a fixed rate loan.", loan_payment),
    ("dates.interpret", "Resolve an English date phrase using an explicit reference date.", interpret_date),
    ("dates.holiday", "Look up a public holiday for a date, country and optional subdivision.", holiday_lookup),
])
DEPENDENCIES.update({"math.integrate_samples": ["scipy"], "math.polynomial_derivative": ["sympy"],
                     "finance.loan_payment": ["numpy_financial"], "dates.interpret": ["dateparser"],
                     "dates.holiday": ["holidays"]})
