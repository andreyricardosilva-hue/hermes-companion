import pathlib

web_server = pathlib.Path("hermes_cli/web_server.py")
content = web_server.read_text(encoding="utf-8")

content = content.replace(
    'allow_origin_regex=r"^https?://(localhost|127\\.0\\.0\\.1)(:\\d+)?$"',
    'allow_origin_regex=r"^https?://(localhost|127\\.0\\.0\\.1|.*\\.playhard\\.app\\.br|playhard\\.app\\.br)(:\\d+)?$"',
)

old_check = "    return hmac.compare_digest(auth.encode(), expected.encode())"
new_check = (
    "    if hmac.compare_digest(auth.encode(), expected.encode()):\n"
    "        return True\n"
    "    static_key = os.environ.get(\"HERMES_STATIC_BEARER_TOKEN\", \"\")\n"
    "    if not static_key:\n"
    "        return False\n"
    "    if not static_key.startswith(\"Bearer \"):\n"
    "        static_key = f\"Bearer {static_key}\"\n"
    "    return hmac.compare_digest(auth.encode(), static_key.encode())"
)
content = content.replace(old_check, new_check)

old_middleware = (
    '@app.middleware("http")\n'
    "async def auth_middleware(request: Request, call_next):\n"
    '    """Require the session token on all /api/ routes except the public list."""\n'
    "    path = request.url.path"
)
new_middleware = (
    '@app.middleware("http")\n'
    "async def auth_middleware(request: Request, call_next):\n"
    '    """Require the session token on all /api/ routes except the public list."""\n'
    '    if request.method == "OPTIONS":\n'
    "        return await call_next(request)\n"
    "    path = request.url.path"
)
content = content.replace(old_middleware, new_middleware)

old_start = "mount_spa(app)"
new_start = (
    "from fastapi import UploadFile, File\n"
    "import shutil\n\n"
    'BASE_WORKSPACE = Path(os.environ.get("HERMES_WORKSPACE", "/home/hermesuser")).resolve()\n\n'
    'def _safe_path(requested_path: str = "") -> Path:\n'
    "    if not requested_path:\n"
    "        return BASE_WORKSPACE\n"
    '    requested_path = requested_path.strip("/")\n'
    "    target = (BASE_WORKSPACE / requested_path).resolve()\n"
    "    if not str(target).startswith(str(BASE_WORKSPACE)):\n"
    '        raise HTTPException(status_code=403, detail="Access denied")\n'
    "    return target\n\n"
    '@app.get("/api/files/list")\n'
    'def list_files(path: str = "", request: Request = None):\n'
    "    _require_token(request)\n"
    "    target_dir = _safe_path(path)\n"
    "    if not target_dir.is_dir():\n"
    '        raise HTTPException(status_code=400, detail="Not a directory")\n'
    "    items = []\n"
    "    for item in target_dir.iterdir():\n"
    "        stat_info = item.stat()\n"
    "        items.append({\n"
    '            "name": item.name,\n'
    '            "isDir": item.is_dir(),\n'
    '            "size": stat_info.st_size if not item.is_dir() else 0,\n'
    '            "mtime": int(stat_info.st_mtime),\n'
    "        })\n"
    "    return {\n"
    '        "currentPath": str(target_dir.relative_to(BASE_WORKSPACE)) if target_dir != BASE_WORKSPACE else "",\n'
    '        "files": items,\n'
    "    }\n\n"
    '@app.get("/api/files/download")\n'
    "def download_file(path: str, request: Request = None):\n"
    "    _require_token(request)\n"
    "    target_file = _safe_path(path)\n"
    "    if not target_file.is_file():\n"
    '        raise HTTPException(status_code=404, detail="File not found")\n'
    "    return FileResponse(target_file, filename=target_file.name)\n\n"
    '@app.post("/api/files/upload")\n'
    'async def upload_file(path: str = "", file: UploadFile = File(...), request: Request = None):\n'
    "    _require_token(request)\n"
    "    target_dir = _safe_path(path)\n"
    "    if not target_dir.is_dir():\n"
    '        raise HTTPException(status_code=400, detail="Target path is not a directory")\n'
    "    destination = target_dir / file.filename\n"
    "    if not str(destination.resolve()).startswith(str(BASE_WORKSPACE)):\n"
    '        raise HTTPException(status_code=403, detail="Access denied")\n'
    '    with destination.open("wb") as buffer:\n'
    "        shutil.copyfileobj(file.file, buffer)\n"
    '    return {"message": "Success"}\n\n'
    '@app.delete("/api/files/delete")\n'
    "def delete_file(path: str, request: Request = None):\n"
    "    _require_token(request)\n"
    "    target = _safe_path(path)\n"
    "    if not target.exists():\n"
    '        raise HTTPException(status_code=404, detail="File or folder not found")\n'
    "    if target.is_dir():\n"
    "        shutil.rmtree(target)\n"
    "    else:\n"
    "        target.unlink()\n"
    '    return {"message": "Deleted"}\n\n'
    '@app.post("/api/files/create-folder")\n'
    "def create_folder(path: str, request: Request = None):\n"
    "    _require_token(request)\n"
    "    target = _safe_path(path)\n"
    "    target.mkdir(parents=True, exist_ok=True)\n"
    '    return {"message": "Created"}\n\n'
    "# WebRTC P2P Proxy Implementation\n"
    "import hashlib\n"
    "import aiohttp\n"
    "import logging\n"
    "import json\n"
    "logger = logging.getLogger('hermes_webrtc')\n"
    "logger.setLevel(logging.INFO)\n\n"
    "async def process_channel_request(channel, message):\n"
    "    try:\n"
    "        req = json.loads(message)\n"
    "        req_id = req.get('id')\n"
    "        method = req.get('method', 'GET')\n"
    "        path = req.get('path', '/')\n"
    "        headers = req.get('headers', {})\n"
    "        body = req.get('body')\n"
    "        local_port = os.environ.get('API_SERVER_PORT', '9119')\n"
    "        url = f'http://127.0.0.1:{local_port}{path}'\n"
    "        request_data = body\n"
    "        if headers.get('X-Hermes-Upload') == 'true' and body:\n"
    "            import base64\n"
    "            upload_data = json.loads(body)\n"
    "            filename = upload_data.get('filename')\n"
    "            file_bytes = base64.b64decode(upload_data.get('base64', ''))\n"
    "            request_data = aiohttp.FormData()\n"
    "            request_data.add_field('file', file_bytes, filename=filename, content_type='application/octet-stream')\n"
    "            del headers['X-Hermes-Upload']\n"
    "            if 'Content-Type' in headers:\n"
    "                del headers['Content-Type']\n"
    "        async with aiohttp.ClientSession() as session:\n"
    "            async with session.request(method, url, headers=headers, data=request_data) as resp:\n"
    "                resp_body = await resp.read()\n"
    "                try:\n"
    "                    resp_data = json.loads(resp_body.decode('utf-8'))\n"
    "                except:\n"
    "                    resp_data = resp_body.decode('utf-8', errors='ignore')\n"
    "                response = {\n"
    "                    'id': req_id,\n"
    "                    'status': resp.status,\n"
    "                    'headers': dict(resp.headers),\n"
    "                    'body': resp_data\n"
    "                }\n"
    "                channel.send(json.dumps(response))\n"
    "    except Exception as e:\n"
    "        logger.error(f'Error processing channel request: {e}')\n\n"
    "async def handle_offer(offer_data, websocket):\n"
    "    from aiortc import RTCPeerConnection, RTCSessionDescription\n"
    "    pc = RTCPeerConnection()\n"
    "    @pc.on('datachannel')\n"
    "    def on_datachannel(channel):\n"
    "        logger.info(f'DataChannel created: {channel.label}')\n"
    "        @channel.on('message')\n"
    "        def on_message(message):\n"
    "            import asyncio\n"
    "            asyncio.create_task(process_channel_request(channel, message))\n"
    "    offer = RTCSessionDescription(sdp=offer_data['sdp'], type=offer_data['type'])\n"
    "    await pc.setRemoteDescription(offer)\n"
    "    answer = await pc.createAnswer()\n"
    "    await pc.setLocalDescription(answer)\n"
    "    await websocket.send(json.dumps({\n"
    "        'type': 'answer',\n"
    "        'sdp': pc.localDescription.sdp\n"
    "    }))\n\n"
    "async def start_webrtc_proxy():\n"
    "    await asyncio.sleep(5)\n"
    "    try:\n"
    "        import aiortc\n"
    "        import websockets\n"
    "    except ImportError:\n"
    "        logger.error('WebRTC dependencies not installed. P2P proxy disabled.')\n"
    "        return\n"
    "    token = os.environ.get('HERMES_STATIC_BEARER_TOKEN', 'default_secret')\n"
    "    room_id = hashlib.sha256(token.encode()).hexdigest()\n"
    "    signaling_url = os.environ.get('HERMES_SIGNALING_URL', f'wss://signaling.playhard.app.br/room/{room_id}')\n"
    "    logger.info(f'Starting WebRTC P2P proxy. Room: {room_id[:10]}...')\n"
    "    while True:\n"
    "        try:\n"
    "            async with websockets.connect(signaling_url) as websocket:\n"
    "                logger.info('Connected to signaling server')\n"
    "                async for message in websocket:\n"
    "                    data = json.loads(message)\n"
    "                    if data.get('type') == 'offer':\n"
    "                        await handle_offer(data, websocket)\n"
    "        except Exception as e:\n"
    "            logger.error(f'Signaling error: {e}. Retrying in 10s...')\n"
    "            await asyncio.sleep(10)\n\n"
    "@app.on_event('startup')\n"
    "async def startup_webrtc():\n"
    "    import asyncio\n"
    "    asyncio.create_task(start_webrtc_proxy())\n\n"
    "mount_spa(app)"
)
content = content.replace(old_start, new_start)

web_server.write_text(content, encoding="utf-8")
print("Hermes dashboard patch applied")
