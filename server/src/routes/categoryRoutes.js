import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import {
  categoryIdParamSchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from '../validations/categoryValidation.js';
import {
  createCategory,
  deleteCategory,
  getCategoryById,
  listCategories,
  updateCategory,
} from '../services/categoryService.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  validate({ body: createCategorySchema }),
  async (req, res) => {
    const category = await createCategory(req.user.id, req.validated.body);
    res.status(201).json({
      status: 'ok',
      category,
    });
  }
);

router.get(
  '/',
  validate({ query: listCategoriesQuerySchema }),
  async (req, res) => {
    const categories = await listCategories(req.user.id, req.validated.query);
    res.json({
      status: 'ok',
      categories,
    });
  }
);

router.get(
  '/:id',
  validate({ params: categoryIdParamSchema }),
  async (req, res) => {
    const category = await getCategoryById(
      req.user.id,
      req.validated.params.id
    );
    res.json({
      status: 'ok',
      category,
    });
  }
);

router.put(
  '/:id',
  validate({ params: categoryIdParamSchema, body: updateCategorySchema }),
  async (req, res) => {
    const category = await updateCategory(
      req.user.id,
      req.validated.params.id,
      req.validated.body
    );
    res.json({
      status: 'ok',
      category,
    });
  }
);

router.delete(
  '/:id',
  validate({ params: categoryIdParamSchema }),
  async (req, res) => {
    const category = await deleteCategory(
      req.user.id,
      req.validated.params.id
    );
    res.json({
      status: 'ok',
      message: 'Category deleted',
      category,
    });
  }
);

export default router;
