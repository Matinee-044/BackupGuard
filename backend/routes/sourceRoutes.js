const express = require('express')
const router = express.Router()
const controller = require('../controllers/sourceController')

router.get('/', controller.listSources)
router.post('/', controller.createSource)
router.put('/:id', controller.updateSource)
router.delete('/:id', controller.deleteSource)
router.post('/:id/test', controller.testSource)

module.exports = router
