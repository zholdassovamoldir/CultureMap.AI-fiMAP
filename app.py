from flask import Flask, render_template, request, jsonify
import requests
import google.generativeai as genai
import os
import csv
from datetime import datetime
from dotenv import load_dotenv

# --- Загрузка ключа ---
load_dotenv()
genai.configure(api_key=os.getenv("GEMINI_API_KEY"))

app = Flask(__name__)

def get_address(lat, lon):
    url = f"https://nominatim.openstreetmap.org/reverse?lat={lat}&lon={lon}&format=json&accept-language=ru"
    r = requests.get(url, headers={'User-Agent': 'CultureMapAI/1.0'})
    data = r.json()
    return data.get("display_name", "Неизвестное место")

# --- Культурные объекты рядом ---
def get_places(lat, lon):
    overpass_url = "https://overpass-api.de/api/interpreter"
    query = f"""
    [out:json][timeout:25];
    (
      node["tourism"="museum"](around:1500,{lat},{lon});
      way["tourism"="museum"](around:1500,{lat},{lon});
      node["tourism"="gallery"](around:1500,{lat},{lon});
      way["tourism"="gallery"](around:1500,{lat},{lon});
      node["amenity"="theatre"](around:1500,{lat},{lon});
      way["amenity"="theatre"](around:1500,{lat},{lon});
      node["amenity"="arts_centre"](around:1500,{lat},{lon});
      way["amenity"="arts_centre"](around:1500,{lat},{lon});
      node["amenity"="library"](around:1500,{lat},{lon});
      way["amenity"="library"](around:1500,{lat},{lon});
      node["historic"="memorial"](around:1500,{lat},{lon});
      way["historic"="memorial"](around:1500,{lat},{lon});
      node["leisure"="park"](around:1500,{lat},{lon});
      way["leisure"="park"](around:1500,{lat},{lon});
      node["amenity"="cinema"](around:1500,{lat},{lon});
      way["amenity"="cinema"](around:1500,{lat},{lon});
      node["amenity"="concert_hall"](around:1500,{lat},{lon});
      way["amenity"="concert_hall"](around:1500,{lat},{lon});
    );
    out center;
    """

    try:
        response = requests.post(overpass_url, data={"data": query}, timeout=25)
        response.raise_for_status()
        data = response.json()
    except Exception as e:
        print("❌ Ошибка Overpass:", e)
        return {}

    places = {}
    for element in data.get("elements", []):
        tags = element.get("tags", {})
        name = tags.get("name")
        if not name:
            continue

        # Категоризация
        if tags.get("tourism") == "museum":
            cat = "Музеи"
        elif tags.get("tourism") == "gallery":
            cat = "Галереи"
        elif tags.get("amenity") == "theatre":
            cat = "Театры"
        elif tags.get("amenity") == "arts_centre":
            cat = "Культурные центры"
        elif tags.get("amenity") == "library":
            cat = "Библиотеки"
        elif tags.get("historic") == "memorial":
            cat = "Памятники"
        elif tags.get("amenity") == "cinema":
            cat = "Кинотеатры"
        elif tags.get("amenity") == "concert_hall":
            cat = "Концертные площадки"
        elif tags.get("leisure") == "park":
            cat = "Парки"
        else:
            continue 

        places.setdefault(cat, []).append(name)

    print(f"✅ Найдено {sum(len(v) for v in places.values())} объектов")
    return places

# --- Анализ через AI ---
def analyze_region(address, places):
    # Собираем список всех мест для анализа
    all_places = [p for cat in places.values() for p in cat]
    places_text = "\n".join([f"- {p}" for p in all_places])

    prompt = f"""
    Ты — AI-панель культурной аналитики, которая анализирует культурные тренды района по открытым данным, активности жителей, соцсетям и посещаемости культурных мест.

Создай краткий, вдохновляющий и структурированный отчёт в современном стиле с эмодзи. 
Формат должен быть ровно таким:

🤖 AI-панель культурных предпочтений
{address}

Привет! 👋 Мы — AI-панель культурной аналитики, которая следит за культурными трендами района, анализируя интересы жителей по событиям, соцсетям и посещаемости.

🎭 Что любят жители
(4–6 пунктов с эмодзи и краткими описаниями культурных интересов района)

🚀 Что в тренде
(2–3 пункта про современные форматы, интересы молодёжи и развитие культурных инициатив района)

📈 Что развивать
(3 конкретных предложения, что стоит развивать в культурной сфере района)

Список найденных культурных объектов:
{places_text}
Сделай краткий, вдохновляющий аналитический отчёт:
1. Какие культурные направления популярны в этом районе.
2. Что интересно молодёжи и активной аудитории.
3. Какие проекты стоит развивать, чтобы повысить вовлечённость.
4. Краткий прогноз — что будет в тренде в ближайший год.

Пиши живо, без канцеляризмов, максимум 250 слов.
"""
    try:
        model = genai.GenerativeModel("gemini-2.0-flash")
        response = model.generate_content(prompt)
        return response.text
    except Exception as e:
        return f"Ошибка при анализе AI: {str(e)}"


# --- Маршруты Flask ---
@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/analyze", methods=["POST"])
def analyze():
    data = request.get_json()
    lat = data.get("lat")
    lon = data.get("lon")

    address = get_address(lat, lon)
    places = get_places(lat, lon)
    analysis = analyze_region(address, places)

    return jsonify({
        "address": address,
        "places": places,
        "analysis": analysis
    })


@app.route("/save_csv", methods=["POST"])
def save_csv():
    """Сохраняет координаты и культурные данные в CSV"""
    try:
        data = request.get_json(force=True)
        if not data:
            return jsonify({"error": "Нет данных"}), 400

        row = {
            "timestamp": datetime.now().isoformat(),
            "lat": data.get("lat"),
            "lon": data.get("lon"),
            "address": data.get("address", "Неизвестно"),
            "totalPlaces": data.get("totalPlaces", 0),
            "level": data.get("level", "unknown")
        }

        file_path = "data.csv"
        file_exists = os.path.isfile(file_path)

        with open(file_path, "a", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=row.keys())
            if not file_exists:
                writer.writeheader()
            writer.writerow(row)

        print(f"✅ Сохранено в data.csv: {row}")
        return jsonify({"status": "ok", "saved": row})

    except Exception as e:
        print("❌ Ошибка сохранения CSV:", e)
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(debug=True)


# --- Вывод списка моделей (по желанию) ---
def print_models():
    for m in genai.list_models():
        print("Model:", m.name, "supports:", m.supported_generation_methods)
