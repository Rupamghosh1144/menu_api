const express = require('express');
const axios = require('axios');

const app = express();
const PORT = 3000;
const BASE_URL = 'https://www.themealdb.com/api/json/v1/1';

// Helper to count ingredients
function countIngredients(meal) {
  let count = 0;
  for (let i = 1; i <= 20; i++) {
    const ingredient = meal[`strIngredient${i}`];
    if (ingredient && ingredient.trim() !== "") {
      count++;
    }
  }
  return count;
}

// Retry logic
async function fetchWithRetry(url, retries = 3, delay = 2000) {
  try {
    return await axios.get(url);
  } catch (error) {
    if (retries > 0 && error.response && error.response.status === 429) {
      console.log(`Rate limited on ${url}. Retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return fetchWithRetry(url, retries - 1, delay * 2);
    }
    // If not 429, it might be a network error or 404. 
    // Note: axios throws on 404 too unless validatedStatus is changed.
    // For search.php, if no meals found, it returns { meals: null } usually, not 404.
    throw error;
  }
}

async function fetchMealsByLetter(letter) {
  try {
    const response = await fetchWithRetry(`${BASE_URL}/search.php?f=${letter}`);
    return response.data.meals || [];
  } catch (error) {
    console.error(`Error fetching for letter ${letter}:`, error.message);
    return [];
  }
}

app.get('/least-ingredients', async (req, res) => {
  try {
    console.log("Starting optimized search (by letter)...");

    let minIngredients = Infinity;
    let mealWithLeastIngredients = null;
    let totalMealsProcessed = 0;

    const alphabet = 'abcdefghijklmnopqrstuvwxyz'.split('');

    for (const letter of alphabet) {
      console.log(`Fetching meals starting with '${letter}'...`);
      const meals = await fetchMealsByLetter(letter);

      if (meals && meals.length > 0) {
        totalMealsProcessed += meals.length;
        for (const meal of meals) {
          const count = countIngredients(meal);
          if (count < minIngredients) {
            minIngredients = count;
            mealWithLeastIngredients = {
              id: meal.idMeal,
              name: meal.strMeal,
              category: meal.strCategory,
              area: meal.strArea,
              count: count,
              ingredients: getIngredientsList(meal),
              thumbnail: meal.strMealThumb
            };
          }
        }
      } else {
        console.log(`No meals found for '${letter}'.`);
      }

      // Delay between letters to respect rate limits (10 req/min => 1 req per 6s)
      // But we can burst a little safely. Let's do 2s delay.
      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    console.log(`Total meals processed: ${totalMealsProcessed}`);

    if (mealWithLeastIngredients) {
      console.log("Meal found:", JSON.stringify(mealWithLeastIngredients, null, 2));
      res.json({
        success: true,
        data: mealWithLeastIngredients
      });
    } else {
      res.status(404).json({ success: false, message: "No meals found." });
    }

  } catch (error) {
    console.error("Error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

function getIngredientsList(meal) {
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ingredient = meal[`strIngredient${i}`];
    const measure = meal[`strMeasure${i}`];
    if (ingredient && ingredient.trim() !== "") {
      ingredients.push(`${measure ? measure.trim() + ' ' : ''}${ingredient.trim()}`);
    }
  }
  return ingredients;
}

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
