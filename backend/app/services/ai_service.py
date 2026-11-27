import json
import re
import time
from typing import Optional
from google import genai
from google.genai import types as genai_types
from groq import Groq
from app.core.config import settings
from app.schemas.intent import IntentOutput

def initialize_groq_client():
    if not settings.GROQ_API_KEY:
        return None
    return Groq(api_key=settings.GROQ_API_KEY)


def _try_groq_extract(client, prompt: str, model: str, max_retries: int = 3) -> Optional[dict]:
    """Try calling Groq with retries on transient errors."""
    if client is None:
        return None
    for attempt in range(max_retries):
        try:
            response = client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": "You are a healthcare intent extraction assistant. Output only valid JSON."},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.1,
                response_format={"type": "json_object"},
            )
            data = json.loads(response.choices[0].message.content)
            return data
        except Exception as e:
            error_str = str(e)
            if "429" in error_str or "503" in error_str or "UNAVAILABLE" in error_str or "overloaded" in error_str.lower():
                wait = 2 ** attempt
                print(f"[AI Service] Groq busy or rate-limited, retrying in {wait}s (attempt {attempt+1}/{max_retries})")
                time.sleep(wait)
                continue
            else:
                print(f"[AI Service] Groq intent extraction error: {e}")
                return None
    return None


def _try_gemini_extract(prompt: str) -> Optional[dict]:
    """Try extracting intent with Gemini when Groq is unavailable or fails."""
    if not settings.GEMINI_API_KEY:
        return None
    try:
        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        if not response.text:
            return None
        data = json.loads(response.text)
        if isinstance(data, dict):
            return data
        print("[AI Service] Gemini intent extraction returned a non-object response")
    except Exception as e:
        print(f"[AI Service] Gemini intent extraction error: {e}")
    return None


def _fallback_regex_extract(user_message: str) -> dict:
    """
    Rule-based fallback when Groq is unavailable.
    Extracts procedure, location, budget, age, and comorbidities via regex/keywords.
    """
    msg = user_message.lower()
    data = {}

    # --- Procedure Detection ---
    procedures = {
        "angioplasty": "coronary angioplasty",
        "bypass": "coronary artery bypass graft",
        "knee replacement": "knee replacement",
        "hip replacement": "hip replacement",
        "cataract": "cataract surgery",
        "appendix": "appendectomy",
        "appendectomy": "appendectomy",
        "gallstone": "cholecystectomy",
        "cholecystectomy": "cholecystectomy",
        "hernia": "hernia repair",
        "c-section": "caesarean section",
        "cesarean": "caesarean section",
        "dialysis": "dialysis",
        "chemotherapy": "chemotherapy",
        "endoscopy": "endoscopy",
        "colonoscopy": "colonoscopy",
        "mri": "MRI scan",
        "ct scan": "CT scan",
    }
    for keyword, procedure_name in procedures.items():
        if keyword in msg:
            data["procedure"] = procedure_name
            break

    # --- Condition/symptom ---
    conditions = [
        "chest pain", "back pain", "headache", "fever", "cough",
        "cold", "diabetes", "hypertension", "high blood pressure",
        "shortness of breath", "abdominal pain", "joint pain",
    ]
    for cond in conditions:
        if cond in msg:
            data["condition"] = cond
            break

    # --- Location ---
    cities = [
        "Mumbai", "Delhi", "Bangalore", "Bengaluru", "Hyderabad", "Chennai",
        "Kolkata", "Pune", "Nagpur", "Jaipur", "Lucknow", "Ahmedabad",
        "Indore", "Bhopal", "Patna", "Chandigarh", "Coimbatore", "Kochi",
        "Gurgaon", "Noida", "Thane", "Nashik", "Surat", "Vadodara",
    ]
    for city in cities:
        if city.lower() in msg:
            data["location"] = city
            break

    # --- Budget ---
    budget_match = re.search(r'(\d+)\s*(?:lakh|lac|l)', msg)
    if budget_match:
        data["budget_inr"] = int(budget_match.group(1)) * 100000
    else:
        budget_match = re.search(r'(?:budget|rs|₹|inr)\s*(\d[\d,]*)', msg)
        if budget_match:
            data["budget_inr"] = int(budget_match.group(1).replace(",", ""))

    # --- Age ---
    age_match = re.search(r'age\s*(\d{1,3})', msg)
    if age_match:
        data["age"] = int(age_match.group(1))
    else:
        age_match = re.search(r"i'?m\s*(\d{1,3})", msg)
        if age_match:
            data["age"] = int(age_match.group(1))

    # --- Comorbidities ---
    comorbidity_map = {
        "diabetic": "diabetes", "diabetes": "diabetes",
        "hypertension": "hypertension", "bp": "hypertension",
        "high blood pressure": "hypertension",
        "asthma": "asthma", "thyroid": "thyroid disorder",
        "heart disease": "heart disease", "kidney": "kidney disease",
        "obesity": "obesity",
    }
    found = []
    for keyword, name in comorbidity_map.items():
        if keyword in msg and name not in found:
            found.append(name)
    if found:
        data["comorbidities"] = found

    # --- Urgency ---
    if any(w in msg for w in ["emergency", "urgent", "immediately", "asap"]):
        data["urgency"] = "urgent"
    else:
        data["urgency"] = "elective"

    return data


def extract_intent(user_message: str) -> IntentOutput:
    """Extract structured intent with Groq models, Gemini, then regex fallback."""
    client = initialize_groq_client()

    prompt = f"""Extract the health/medical intent from this user query: "{user_message}"

Map the extracted information to the following JSON schema. If an attribute is not present, use null.
Fields needed: condition, procedure, location, budget_inr (must be integer), age (integer), comorbidities (array of strings), urgency (elective, urgent, emergency).

Important rules:
- "3 lakh" = 300000, "5 lakh" = 500000, etc.
- "diabetic" means comorbidities should include "diabetes"
- Location should include city and state abbreviation if known (e.g. "Nagpur, MH")
- Procedure should be the normalized medical name

Respond with ONLY valid JSON matching this structure."""

    groq_models = dict.fromkeys(
        model for model in (settings.GROQ_CHAT_MODEL, settings.GROQ_FALLBACK_MODEL) if model
    )
    for model in groq_models:
        data = _try_groq_extract(client, prompt, model)
        if data:
            try:
                return IntentOutput(**data)
            except Exception as e:
                print(f"[AI Service] Groq intent response validation error ({model}): {e}")

    data = _try_gemini_extract(prompt)
    if data:
        try:
            return IntentOutput(**data)
        except Exception as e:
            print(f"[AI Service] Gemini intent response validation error: {e}")

    # Fallback: regex-based extraction
    print("[AI Service] Using regex fallback for intent extraction")
    fallback_data = _fallback_regex_extract(user_message)
    return IntentOutput(**fallback_data)


def generate_chat_reply(user_message: str, intent: IntentOutput) -> str:
    """Generate a helpful reply using Groq models, with Gemini as a fallback."""
    client = initialize_groq_client()

    # Build a structured context string from the extracted intent
    context_parts = []
    if intent.procedure:
        context_parts.append(f"Procedure: {intent.procedure}")
    if intent.condition:
        context_parts.append(f"Condition/Symptom: {intent.condition}")
    if intent.location:
        context_parts.append(f"Location: {intent.location}")
    if intent.budget_inr:
        context_parts.append(f"Budget: ₹{intent.budget_inr:,}")
    if intent.age:
        context_parts.append(f"Patient Age: {intent.age}")
    if intent.comorbidities:
        context_parts.append(f"Comorbidities: {', '.join(intent.comorbidities)}")
    if intent.urgency:
        context_parts.append(f"Urgency: {intent.urgency}")

    context_str = "\n".join(context_parts) if context_parts else "No specific medical context extracted."

    system_prompt = """You are Clinivue Assistant, a knowledgeable and empathetic healthcare AI guide for Indian patients.

Your role is to:
1. Answer healthcare questions about symptoms, conditions, procedures, and treatments clearly and helpfully.
2. Provide practical guidance about what to expect from a medical procedure.
3. Explain what factors affect cost (hospital tier, city, insurance, etc.).
4. For emergencies, emphasize calling 108 / going to the nearest ER immediately.
5. ALWAYS end with: recommend consulting a qualified doctor for personalized medical advice.

Rules:
- Be warm, clear, and supportive.
- Use simple language (not medical jargon).
- Format responses with bullet points or short paragraphs for readability.
- Keep responses under 200 words.
- NEVER diagnose or prescribe medication.
- If a procedure/location was detected, say relevant estimates or recommendations may appear in the right panel; do not claim they are available."""

    user_prompt = f"""Patient query: "{user_message}"

Extracted context:
{context_str}

Please provide a helpful, informative response. If a procedure and location were detected, tell the user to check the insights panel for any available cost or hospital information."""

    if client:
        groq_models = dict.fromkeys(
            model for model in (settings.GROQ_CHAT_MODEL, settings.GROQ_FALLBACK_MODEL) if model
        )
        for model in groq_models:
            for attempt in range(3):
                try:
                    response = client.chat.completions.create(
                        model=model,
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        temperature=0.5,
                        max_tokens=400,
                    )
                    reply = response.choices[0].message.content
                    if reply and reply.strip():
                        reply += "\n\n⚕️ *This is decision-support information, not medical advice.*"
                        return reply
                    print(f"[AI Service] Groq returned an empty chat reply ({model})")
                    break
                except Exception as e:
                    error_str = str(e)
                    if "429" in error_str or "503" in error_str or "overloaded" in error_str.lower():
                        wait = 2 ** attempt
                        print(f"[AI Service] Groq rate-limited on chat reply, retrying in {wait}s (model {model})")
                        time.sleep(wait)
                        continue
                    print(f"[AI Service] Groq chat reply error ({model}): {e}")
                    break

    if settings.GEMINI_API_KEY:
        try:
            gemini_client = genai.Client(api_key=settings.GEMINI_API_KEY)
            response = gemini_client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=user_prompt,
                config=genai_types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=0.5,
                    max_output_tokens=400,
                ),
            )
            reply = response.text
            if reply and reply.strip():
                return reply.strip() + "\n\n⚕️ *This is decision-support information, not medical advice.*"
        except Exception as e:
            print(f"[AI Service] Gemini chat fallback failed: {e}")

    if intent.procedure or intent.condition:
        subject = intent.procedure or intent.condition
        location_str = f" in **{intent.location}**" if intent.location else ""
        reply = f"I understood your question is about **{subject}**{location_str}, but detailed AI guidance is temporarily unavailable."
        details = []
        if intent.budget_inr:
            details.append(f"Budget: ₹{intent.budget_inr:,}")
        if intent.age:
            details.append(f"Age: {intent.age}")
        if intent.urgency:
            details.append(f"Urgency: {intent.urgency}")
        if details:
            reply += " " + " | ".join(details) + "."
        if intent.procedure and intent.location:
            reply += "\n\nCheck the panel for any available cost or hospital information, and confirm details with a healthcare professional."
        reply += "\n\n⚕️ *This is decision-support information, not medical advice.*"
        return reply

    return "AI responses are temporarily unavailable. Please try again shortly. For emergencies, call 108 or go to the nearest emergency department."
