import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import {
  createSpaceSchema,
  listSpacesQuerySchema,
  spaceIdParamSchema,
  updateSpaceSchema,
} from '../validations/spaceValidation.js';
import {
  archiveSpace,
  createSpace,
  deleteSpace,
  getSpaceById,
  listSpaces,
  restoreSpace,
  updateSpace,
} from '../services/spaceService.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  validate({ body: createSpaceSchema }),
  async (req, res) => {
    const space = await createSpace(req.user.id, req.validated.body);
    res.status(201).json({
      status: 'ok',
      space,
    });
  }
);

router.get(
  '/',
  validate({ query: listSpacesQuerySchema }),
  async (req, res) => {
    const spaces = await listSpaces(req.user.id, req.validated.query);
    res.json({
      status: 'ok',
      spaces,
    });
  }
);

router.get(
  '/:id',
  validate({ params: spaceIdParamSchema }),
  async (req, res) => {
    const space = await getSpaceById(req.user.id, req.validated.params.id);
    res.json({
      status: 'ok',
      space,
    });
  }
);

router.put(
  '/:id',
  validate({ params: spaceIdParamSchema, body: updateSpaceSchema }),
  async (req, res) => {
    const space = await updateSpace(
      req.user.id,
      req.validated.params.id,
      req.validated.body
    );
    res.json({
      status: 'ok',
      space,
    });
  }
);

router.patch(
  '/:id/archive',
  validate({ params: spaceIdParamSchema }),
  async (req, res) => {
    const space = await archiveSpace(req.user.id, req.validated.params.id);
    res.json({
      status: 'ok',
      message: 'Financial space archived',
      space,
    });
  }
);

router.patch(
  '/:id/restore',
  validate({ params: spaceIdParamSchema }),
  async (req, res) => {
    const space = await restoreSpace(req.user.id, req.validated.params.id);
    res.json({
      status: 'ok',
      message: 'Financial space restored',
      space,
    });
  }
);

router.delete(
  '/:id',
  validate({ params: spaceIdParamSchema }),
  async (req, res) => {
    const result = await deleteSpace(req.user.id, req.validated.params.id);
    res.json({
      status: 'ok',
      message: 'Financial space deleted. Its history has been preserved.',
      ...result,
    });
  }
);

export default router;
