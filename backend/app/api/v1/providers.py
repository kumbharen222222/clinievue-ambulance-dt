"""
Provider Ranking Engine — Uses Gemini + Google Search to find REAL hospitals.
No mock data. Returns actual hospitals near the user's city.
"""

import json
import math
import time
from typing import Optional
from fastapi import APIRouter
from google import genai
from google.genai import types as genai_types
from groq import Groq

from app.schemas.provider import ProviderRequest, ProviderListResponse, ProviderOutput, ScoreBreakdown
from app.schemas.intent import ConfidenceEnvelope
from app.core.config import settings

router = APIRouter()


def _fetch_real_hospitals(
    procedure: str,
    city: str,
    budget_inr: Optional[int],
    location_lat: Optional[float] = None,
    location_lng: Optional[float] = None,
    location_accuracy_m: Optional[float] = None,
) -> Optional[list]:
    """Use Gemini with Google Search grounding to find real hospitals."""
    if not settings.GEMINI_API_KEY:
        return None
    client = genai.Client(api_key=settings.GEMINI_API_KEY)

    budget_hint = ""
    if budget_inr:
        budget_hint = f"The patient's budget is approximately ₹{budget_inr:,}. Prioritize hospitals within this range."

    has_gps_origin = location_lat is not None and location_lng is not None
    origin_hint = ""
    distance_hint = f"estimated distance from the center of {city}"
    if has_gps_origin:
        accuracy_hint = (
            f" The GPS accuracy radius is approximately {location_accuracy_m:.0f} meters."
            if location_accuracy_m is not None
            else ""
        )
        origin_hint = (
            f"The user's precise search origin is latitude {location_lat}, longitude {location_lng}."
            f"{accuracy_hint} Search near this point, not the city center."
        )
        distance_hint = "distance from the user's precise GPS coordinates"

    prompt = f"""Search the web for the top 3-5 REAL hospitals in or near {city}, India that perform "{procedure}".

{origin_hint}
{budget_hint}

Search hospital listing sites like:
- Practo, Credihealth, Lyfboat, Pristyn Care
- Hospital websites (Apollo, Fortis, Max, Narayana Health, Medanta, etc.)
- Google Maps hospital listings

For each hospital, return a JSON array of objects with:
{{
  "name": "<actual hospital name>",
  "city": "{city}",
  "lat": <hospital latitude as a decimal number, or null if not verified>,
  "lng": <hospital longitude as a decimal number, or null if not verified>,
  "nabh_accredited": <true/false based on what you find>,
  "price_tier": "<budget|mid|premium>",
  "distance_km": <estimated distance in km from {distance_hint}, float>,
  "clinical_match": <0.0-1.0 how well this hospital matches the procedure>,
  "reputation": <0.0-1.0 based on ratings/reviews found>,
  "affordability": <0.0-1.0 how affordable compared to alternatives>,
  "why": "<1-2 sentence explanation why this hospital is recommended, mentioning real facts you found>",
  "contact": "<phone number or 'N/A' if not found>"
}}

Rules:
- Return ONLY real, existing hospitals. Do NOT invent hospital names.
- Include coordinates only when supported by a reliable listing or map result; otherwise use null.
- Ensure impeccable spelling, vocabulary, and grammar in your response. Double-check the EXACT official spelling of hospital names (e.g., 'Apollo', not 'Appollo').
- When GPS coordinates are provided, prioritize hospitals geographically nearest to that origin, then consider clinical quality and affordability.
- Rank by best overall fit (clinical quality + affordability + reputation) when no GPS origin is provided.
- Return 3-5 hospitals maximum.
- Return ONLY a valid JSON array, nothing else.
"""

    for attempt in range(3):
        try:
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    response_mime_type="application/json",
                    tools=[genai_types.Tool(
                        google_search=genai_types.GoogleSearch()
                    )],
                ),
            )
            data = json.loads(response.text)
            if isinstance(data, list) and len(data) > 0:
                return data

        except Exception as e:
            error_str = str(e)
            if "503" in error_str or "UNAVAILABLE" in error_str:
                time.sleep(2 ** attempt)
                continue
            print(f"[ProviderEngine] Gemini error: {e}")

            # Fallback without grounding
            try:
                response = client.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=prompt,
                    config=genai_types.GenerateContentConfig(
                        response_mime_type="application/json",
                    ),
                )
                data = json.loads(response.text)
                if isinstance(data, list) and len(data) > 0:
                    return data
            except Exception as e2:
                print(f"[ProviderEngine] Fallback failed: {e2}")
                if "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e) or "429" in str(e2) or "RESOURCE_EXHAUSTED" in str(e2):
                    if settings.GROQ_API_KEY:
                        print("[ProviderEngine] Gemini Quota Exceeded. Falling back to Groq.")
                        groq_client = Groq(api_key=settings.GROQ_API_KEY)
                        groq_models = dict.fromkeys(
                            model
                            for model in (settings.GROQ_CHAT_MODEL, settings.GROQ_FALLBACK_MODEL)
                            if model
                        )
                        for model in groq_models:
                            try:
                                groq_response = groq_client.chat.completions.create(
                                    model=model,
                                    messages=[
                                        {"role": "system", "content": "You are a helpful assistant that outputs only valid JSON arrays."},
                                        {"role": "user", "content": prompt},
                                    ],
                                    temperature=0.2,
                                )
                                groq_text = groq_response.choices[0].message.content
                                if not groq_text:
                                    raise ValueError("Groq returned an empty hospital list.")
                                start_idx = groq_text.find('[')
                                end_idx = groq_text.rfind(']')
                                if start_idx != -1 and end_idx != -1:
                                    groq_data = json.loads(groq_text[start_idx:end_idx + 1])
                                    if isinstance(groq_data, list) and len(groq_data) > 0:
                                        for hospital in groq_data:
                                            if isinstance(hospital, dict):
                                                hospital["_source"] = "groq_fallback"
                                        return groq_data
                                raise ValueError("Groq returned no valid hospital list.")
                            except Exception as groq_err:
                                print(f"[ProviderEngine] Groq fallback failed ({model}): {groq_err}")
                    return [{"_error": "quota_exceeded"}]
                continue

    return None


@router.post("/", response_model=ProviderListResponse)
def get_providers(request: ProviderRequest):
    """Fetch real hospital recommendations using Gemini + Google Search."""

    hospitals = _fetch_real_hospitals(
        procedure=request.procedure,
        city=request.location,
        budget_inr=request.budget_inr,
        location_lat=request.location_lat,
        location_lng=request.location_lng,
        location_accuracy_m=request.location_accuracy_m,
    )
    used_unverified_fallback = bool(
        hospitals and any(h.get("_source") == "groq_fallback" for h in hospitals)
    )

    if hospitals is None or (len(hospitals) > 0 and hospitals[0].get("_error") == "quota_exceeded"):
        err_msg = "Gemini API Quota Exceeded. Please try again later." if hospitals and len(hospitals) > 0 and hospitals[0].get("_error") == "quota_exceeded" else "Could not search for hospitals. Please try again."
        # If Gemini is completely down, return a helpful error
        return ProviderListResponse(
            providers=[],
            confidence=ConfidenceEnvelope(
                confidence_score=0.0,
                risk_flags=["ai_service_unavailable"],
                assumptions=[err_msg],
            ),
        )

    providers = []
    for i, h in enumerate(hospitals):
        # Extract scores safely
        clinical = float(h.get("clinical_match", 0.75))
        reputation = float(h.get("reputation", 0.70))
        distance = float(h.get("distance_km", 5.0))
        hospital_lat = h.get("lat")
        hospital_lng = h.get("lng")
        if not (
            isinstance(hospital_lat, (int, float))
            and isinstance(hospital_lng, (int, float))
            and math.isfinite(hospital_lat)
            and math.isfinite(hospital_lng)
            and -90 <= hospital_lat <= 90
            and -180 <= hospital_lng <= 180
        ):
            hospital_lat = None
            hospital_lng = None
        if (
            request.location_lat is not None
            and request.location_lng is not None
            and hospital_lat is not None
            and hospital_lng is not None
        ):
            computed_distance = _haversine_distance_km(
                request.location_lat,
                request.location_lng,
                float(hospital_lat),
                float(hospital_lng),
            )
            if computed_distance is not None:
                distance = computed_distance
        affordability = float(h.get("affordability", 0.70))

        # Composite score (weighted)
        score = round(
            clinical * 0.30 +
            reputation * 0.25 +
            affordability * 0.25 +
            (1.0 - min(distance / 30.0, 1.0)) * 0.10 +
            0.10,  # base
            2
        )

        why_this_hospital = h.get("why", "Recommended based on search results.")
        if used_unverified_fallback:
            why_this_hospital += " AI-generated fallback; confirm location and services directly with the hospital."

        providers.append(
            ProviderOutput(
                hospital_id=f"hosp_{i+1:03d}",
                name=h.get("name", f"Hospital {i+1}"),
                city=h.get("city", request.location),
                lat=hospital_lat if isinstance(hospital_lat, (int, float)) else None,
                lng=hospital_lng if isinstance(hospital_lng, (int, float)) else None,
                rank=i + 1,
                score=min(score, 0.99),
                score_breakdown=ScoreBreakdown(
                    clinical_match=clinical,
                    reputation=reputation,
                    distance_km=distance,
                    affordability=affordability,
                    capacity=0.75,
                ),
                nabh_accredited=bool(h.get("nabh_accredited", False)),
                price_tier=h.get("price_tier", "mid"),
                why_this_hospital=why_this_hospital,
                contact=h.get("contact", "N/A"),
            )
        )

    if request.location_lat is not None and request.location_lng is not None:
        providers.sort(key=lambda p: (p.score_breakdown.distance_km, -p.score))
    else:
        providers.sort(key=lambda p: p.score, reverse=True)
    for i, p in enumerate(providers):
        p.rank = i + 1

    return ProviderListResponse(
        providers=providers,
        confidence=ConfidenceEnvelope(
            confidence_score=0.4 if used_unverified_fallback else 0.82,
            risk_flags=["unverified_ai_fallback"] if used_unverified_fallback else [],
            assumptions=(
                ["AI-generated without live web verification; confirm hospital details directly",
                 "Hospital coordinates and distances may be unverified"]
                if used_unverified_fallback
                else [
                    "Hospital data sourced from web search",
                    "Distances are calculated from GPS coordinates when hospital coordinates are available; otherwise they are approximate",
                ]
            ),
        ),
    )


def _haversine_distance_km(
    origin_lat: float,
    origin_lng: float,
    destination_lat: float,
    destination_lng: float,
) -> Optional[float]:
    coordinates = (origin_lat, origin_lng, destination_lat, destination_lng)
    if not all(math.isfinite(value) for value in coordinates):
        return None
    if not (-90 <= origin_lat <= 90 and -90 <= destination_lat <= 90):
        return None
    if not (-180 <= origin_lng <= 180 and -180 <= destination_lng <= 180):
        return None

    earth_radius_km = 6371.0
    lat_delta = math.radians(destination_lat - origin_lat)
    lng_delta = math.radians(destination_lng - origin_lng)
    haversine = (
        math.sin(lat_delta / 2) ** 2
        + math.cos(math.radians(origin_lat))
        * math.cos(math.radians(destination_lat))
        * math.sin(lng_delta / 2) ** 2
    )
    haversine = min(1.0, max(0.0, haversine))
    return round(
        earth_radius_km * 2 * math.atan2(math.sqrt(haversine), math.sqrt(1 - haversine)),
        2,
    )
