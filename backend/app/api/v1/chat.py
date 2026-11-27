from fastapi import APIRouter, HTTPException
from app.schemas.intent import ChatRequest, ChatResponse, ConfidenceEnvelope, IntentOutput
from app.services.ai_service import extract_intent, generate_chat_reply
from app.services.safety_classifier import PROMPT_GUARD_THRESHOLD, get_prompt_injection_score

router = APIRouter()

@router.post("/", response_model=ChatResponse)
def handle_chat(request: ChatRequest):
    injection_score = get_prompt_injection_score(request.message)
    if injection_score is None:
        return ChatResponse(
            reply="I can’t process this message because the safety check is temporarily unavailable. Please try again shortly.",
            intent=IntentOutput(),
            suggested_actions=[],
            confidence=ConfidenceEnvelope(
                confidence_score=0.0,
                risk_flags=["prompt_guard_unavailable"],
                assumptions=[],
            ),
        )
    if injection_score >= PROMPT_GUARD_THRESHOLD:
        return ChatResponse(
            reply="I can’t process this message because it appears to contain instructions that override the assistant’s safeguards. Please rephrase your healthcare question.",
            intent=IntentOutput(),
            suggested_actions=[],
            confidence=ConfidenceEnvelope(
                confidence_score=0.0,
                risk_flags=["prompt_injection_detected"],
                assumptions=[],
            ),
        )

    intent = extract_intent(request.message)
    reply = generate_chat_reply(request.message, intent)
    
    suggested_actions = ["show_providers"]
    if intent.procedure:
        suggested_actions.append("estimate_cost")
        
    return ChatResponse(
        reply=reply,
        intent=intent,
        suggested_actions=suggested_actions,
        confidence=ConfidenceEnvelope(
            confidence_score=0.85,
            risk_flags=[],
            assumptions=[]
        )
    )
