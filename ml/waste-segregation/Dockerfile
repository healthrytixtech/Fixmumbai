# CPU inference image for the waste-segregation sidecar (prototype / staging).
# Build from this directory:  docker build -t waste-cv:<tag> .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/hf HF_HUB_OFFLINE=0 \
    OMP_NUM_THREADS=2 TORCH_NUM_THREADS=2

WORKDIR /app

RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY requirements-serve.txt .
RUN pip install --no-cache-dir -r requirements-serve.txt

# Bake the SigLIP 2 weights into the image so the container never downloads at runtime.
ARG MODEL=google/siglip2-base-patch16-224
RUN python -c "from huggingface_hub import snapshot_download as d; d('$MODEL', allow_patterns=['*.json','*.safetensors','*.model','*.txt'])" \
    && chmod -R a+rX /opt/hf
ENV HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1

COPY waste_cv ./waste_cv
COPY scripts/serve.py scripts/predict.py scripts/__init__.py ./scripts/
COPY artifacts/head.npz artifacts/head.json artifacts/calibration.json ./artifacts/

RUN useradd -r -u 10001 app && mkdir -p /out && chown app /out
USER app

ENV HOST=0.0.0.0 PORT=8000 WASTE_ARTIFACTS=/app/artifacts WASTE_MODE=ensemble
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=4).status==200 else 1)"
CMD ["python", "scripts/serve.py"]
