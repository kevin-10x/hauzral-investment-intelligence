FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py *.html ./
ENV DB_PATH=/data/hauzral.db
RUN mkdir /data && useradd app && chown app /data
USER app
HEALTHCHECK CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/health')"
CMD ["sh","-c","test \"$MULTI_USER\" = 1 || exit 1; exec uvicorn app:app --host 0.0.0.0 --port 8000"]
