"""Resume an existing WebUI session and set reasoning before admitting its prompt."""
import json
import os
import subprocess
import sys

hermes = "/home/pc/.hermes/hermes-agent/.hermes/bin/hermes"
reasoning, session_id = sys.argv[1:]
if reasoning not in {"low", "high"}:
    raise SystemExit("Unsupported reasoning level")

# Ask the launcher for the installed interpreter so Hermes updates can move it.
runtime = json.loads(subprocess.check_output([hermes, "--print-runtime-command"]))
bootstrap = """
import os
import sys

sys.path.insert(0, "/home/pc/.hermes/hermes-agent")
import hermes_bootstrap
from hermes_cli.gateway_chat_view import GatewayChatView
from hermes_cli.main import main

level, session_id = sys.argv[1:]
submit = GatewayChatView.submit

async def submit_with_reasoning(view, text):
    result = await view.client.rpc(
        "config.set", session_id=view.session_id, key="reasoning",
        scope="session", value=level,
    )
    if result.get("value") != level:
        raise RuntimeError("Hermes did not confirm the requested reasoning level")
    return await submit(view, text)

GatewayChatView.submit = submit_with_reasoning
sys.argv = ["hermes", "chat", "--query-file", "-", "--format", "stream-json",
            "--source", "tool", "--resume", session_id]
raise SystemExit(main())
"""
env = {key: value for key, value in os.environ.items()
       if key not in {"PYTHONHOME", "PYTHONPATH", "VIRTUAL_ENV"}}
env["HERMES_HOME"] = "/home/pc/.hermes/profiles/jessica"
os.execve(runtime[0], [runtime[0], "-I", "-c", bootstrap, reasoning, session_id], env)
