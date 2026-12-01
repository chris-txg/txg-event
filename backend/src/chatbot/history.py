"""Bounded, immutable conversational context; never a source of evidence."""

import json
from dataclasses import dataclass

from django.views.decorators.debug import sensitive_variables

from .input import has_unsafe_controls, redact_question

MAX_HISTORY_EXCHANGES = 3
MAX_HISTORY_BYTES = 4096


@dataclass(frozen=True)
class ConversationHistory:
    exchanges: tuple = ()
    omitted: int = 0

    def as_payload(self):
        return [{"question": question, "answer": answer} for question, answer in self.exchanges]

    @property
    def serialized_bytes(self):
        # Match _complete's JSON escaping/separators, including the field wrapper.
        return len(json.dumps({"conversation_history": self.as_payload()}).encode("utf-8"))


EMPTY_HISTORY = ConversationHistory()


@sensitive_variables()
def bound_history(newest_first):
    """Retain whole, redacted exchanges. Never reach past a budget/invalid gap."""
    selected = []
    rows = newest_first[:MAX_HISTORY_EXCHANGES]
    for question, answer in rows:
        if any(not isinstance(text, str) or not text.strip() or has_unsafe_controls(text)
               for text in (question, answer)):
            break
        pair = (redact_question(question), redact_question(answer))
        candidate = ConversationHistory(tuple(reversed([*selected, pair])))
        if candidate.serialized_bytes > MAX_HISTORY_BYTES:
            break
        selected.append(pair)
    return ConversationHistory(tuple(reversed(selected)), len(rows) - len(selected))
